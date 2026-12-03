const token = process.env.GH_TOKEN
const repository = process.env.GITHUB_REPOSITORY
const prNumberRaw = process.env.PR_NUMBER
const headSha = process.env.HEAD_SHA

if (!token || !repository || !prNumberRaw || !headSha) {
    throw new Error('GH_TOKEN, GITHUB_REPOSITORY, PR_NUMBER, and HEAD_SHA are required')
}

const prNumber = Number(prNumberRaw)
if (!Number.isInteger(prNumber) || prNumber <= 0) {
    throw new Error(`Invalid PR_NUMBER: ${prNumberRaw}`)
}

const [owner, repo] = repository.split('/')
if (!owner || !repo) {
    throw new Error(`Invalid GITHUB_REPOSITORY: ${repository}`)
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const ghRequest = async (path, options = {}) => {
    const res = await fetch(`https://api.github.com${path}`, {
        ...options,
        headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
            'User-Agent': 'mypills-dependabot-auto-merge',
            ...(options.body ? { 'Content-Type': 'application/json' } : {}),
            ...options.headers,
        },
    })

    const text = await res.text()
    let data = null
    if (text) {
        try {
            data = JSON.parse(text)
        } catch {
            data = text
        }
    }

    return { ok: res.ok, status: res.status, data }
}

const parseVersion = (raw) => {
    const cleaned = raw.trim().replace(/^(?:\^|~|>=|<=|>|<|=|v)+/i, '')
    const match = cleaned.match(/^(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/)
    if (!match) return null

    return {
        major: Number(match[1]),
        minor: Number(match[2] ?? 0),
        patch: Number(match[3] ?? 0),
        prerelease: match[4] ?? null,
    }
}

const classifySemverUpdate = (title) => {
    const match = title.match(/\bfrom\s+([^\s]+)\s+to\s+([^\s]+)/i)
    if (!match) return 'unknown'

    const oldVer = parseVersion(match[1])
    const newVer = parseVersion(match[2])
    if (!oldVer || !newVer) return 'unknown'

    if (newVer.major !== oldVer.major) return 'major'
    if (newVer.minor !== oldVer.minor) return 'minor'
    if (newVer.patch !== oldVer.patch) return 'patch'
    if (oldVer.prerelease && !newVer.prerelease) return 'patch'

    return 'unknown'
}

const areAllChecksGreen = async (sha) => {
    const checksRes = await ghRequest(`/repos/${owner}/${repo}/commits/${sha}/check-runs?per_page=100`)
    if (!checksRes.ok) {
        throw new Error(`Failed to list check runs (${checksRes.status}): ${JSON.stringify(checksRes.data)}`)
    }

    const checkRuns = (checksRes.data?.check_runs || []).filter((run) => run.name !== 'auto-merge')
    if (checkRuns.length === 0) {
        console.log(`No check runs found for ${sha}; skipping merge.`)
        return false
    }

    const allowedConclusions = new Set(['success', 'skipped', 'neutral'])
    for (const run of checkRuns) {
        if (run.status !== 'completed' || !allowedConclusions.has(run.conclusion)) {
            console.log(`Check "${run.name}" is not green (status=${run.status}, conclusion=${run.conclusion}).`)
            return false
        }
    }

    for (const requiredJob of ['install', 'test', 'deploy', 'e2e-test']) {
        const passed = checkRuns.some(
            (run) => run.name === requiredJob && run.status === 'completed' && run.conclusion === 'success',
        )
        if (!passed) {
            console.log(`Required job "${requiredJob}" did not succeed on ${sha}.`)
            return false
        }
    }

    const statusRes = await ghRequest(`/repos/${owner}/${repo}/commits/${sha}/status`)
    if (!statusRes.ok) {
        throw new Error(`Failed to fetch commit status (${statusRes.status}): ${JSON.stringify(statusRes.data)}`)
    }

    const statuses = statusRes.data?.statuses || []
    if (statuses.length > 0 && statusRes.data.state !== 'success') {
        console.log(`Combined commit status is "${statusRes.data.state}"; skipping merge.`)
        return false
    }

    return true
}

const getMergeablePr = async () => {
    for (let attempt = 0; attempt < 4; attempt++) {
        const res = await ghRequest(`/repos/${owner}/${repo}/pulls/${prNumber}`)
        if (!res.ok) {
            throw new Error(`Failed to fetch PR #${prNumber} (${res.status}): ${JSON.stringify(res.data)}`)
        }
        if (res.data.mergeable !== null || attempt === 3) {
            return res.data
        }
        await sleep(3000)
    }
    return null
}

const main = async () => {
    const pr = await getMergeablePr()
    if (
        !pr ||
        pr.state !== 'open' ||
        pr.base?.ref !== 'main' ||
        pr.head?.sha !== headSha ||
        pr.user?.login !== 'dependabot[bot]' ||
        pr.draft
    ) {
        console.log(`PR #${prNumber} is not eligible (state=${pr?.state}, base=${pr?.base?.ref}, sha=${pr?.head?.sha}, user=${pr?.user?.login}, draft=${pr?.draft}).`)
        return
    }

    const updateType = classifySemverUpdate(pr.title)
    console.log(`PR #${pr.number}: "${pr.title}" -> updateType=${updateType}`)
    if (updateType !== 'minor' && updateType !== 'patch') {
        console.log(`Skipping auto-merge for PR #${pr.number} (only minor and patch updates are eligible).`)
        return
    }

    const green = await areAllChecksGreen(headSha)
    if (!green) {
        console.log(`Skipping auto-merge for PR #${pr.number}: not all checks are green.`)
        return
    }

    if (pr.mergeable === false) {
        console.log(`Skipping auto-merge for PR #${pr.number}: PR has merge conflicts.`)
        return
    }

    const mergePayload = JSON.stringify({
        commit_title: `${pr.title} (#${pr.number})`,
        merge_method: 'squash',
        sha: headSha,
    })

    let mergeRes = await ghRequest(`/repos/${owner}/${repo}/pulls/${pr.number}/merge`, {
        method: 'PUT',
        body: mergePayload,
    })

    if (!mergeRes.ok && (mergeRes.status === 405 || mergeRes.status === 422)) {
        const message = String(mergeRes.data?.message || '')
        if (/review|approv/i.test(message)) {
            console.log(`PR #${pr.number} requires approval; submitting approving review and retrying merge.`)
            const reviewRes = await ghRequest(`/repos/${owner}/${repo}/pulls/${pr.number}/reviews`, {
                method: 'POST',
                body: JSON.stringify({ event: 'APPROVE' }),
            })
            if (reviewRes.ok) {
                mergeRes = await ghRequest(`/repos/${owner}/${repo}/pulls/${pr.number}/merge`, {
                    method: 'PUT',
                    body: mergePayload,
                })
            } else {
                console.log(`Unable to submit approving review (${reviewRes.status}): ${JSON.stringify(reviewRes.data)}`)
            }
        }
    }

    if (!mergeRes.ok) {
        throw new Error(`Failed to merge PR #${pr.number} (${mergeRes.status}): ${JSON.stringify(mergeRes.data)}`)
    }

    console.log(`Successfully squash-merged PR #${pr.number}.`)

    const refPath = pr.head.ref.split('/').map(encodeURIComponent).join('/')
    const deleteRes = await ghRequest(`/repos/${owner}/${repo}/git/refs/heads/${refPath}`, {
        method: 'DELETE',
    })
    if (deleteRes.ok) {
        console.log(`Deleted branch ${pr.head.ref}.`)
    } else if (deleteRes.status !== 404 && deleteRes.status !== 422) {
        console.log(`Note: could not delete branch ${pr.head.ref} (${deleteRes.status}).`)
    }
}

main().catch((err) => {
    console.error(err)
    process.exit(1)
})
