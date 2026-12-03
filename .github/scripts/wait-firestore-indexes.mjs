import { createSign } from 'node:crypto'
import { readFileSync } from 'node:fs'

const saPath = process.env.GOOGLE_APPLICATION_CREDENTIALS
if (!saPath) {
    throw new Error('GOOGLE_APPLICATION_CREDENTIALS is required')
}

const sa = JSON.parse(readFileSync(saPath, 'utf8'))
const projectId = process.env.GCLOUD_PROJECT || sa.project_id
if (!projectId) {
    throw new Error('GCLOUD_PROJECT or service account project_id is required')
}

const base64Url = (input) =>
    Buffer.from(typeof input === 'string' ? input : JSON.stringify(input))
        .toString('base64')
        .replace(/=/g, '')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')

const getAccessToken = async () => {
    const now = Math.floor(Date.now() / 1000)
    const header = base64Url({ alg: 'RS256', typ: 'JWT' })
    const claim = base64Url({
        iss: sa.client_email,
        scope: 'https://www.googleapis.com/auth/datastore',
        aud: 'https://oauth2.googleapis.com/token',
        iat: now,
        exp: now + 3600,
    })
    const unsigned = `${header}.${claim}`
    const signer = createSign('RSA-SHA256')
    signer.update(unsigned)
    const signature = signer.sign(sa.private_key, 'base64url')
    const assertion = `${unsigned}.${signature}`

    const res = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
            assertion,
        }),
    })
    if (!res.ok) {
        throw new Error(`Failed to fetch OAuth token (${res.status}): ${await res.text()}`)
    }
    const json = await res.json()
    return json.access_token
}

const listCreatingIndexes = async (token) => {
    const creating = []
    let pageToken = ''
    do {
        const url = new URL(`https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/collectionGroups/-/indexes`)
        if (pageToken) url.searchParams.set('pageToken', pageToken)
        const res = await fetch(url, {
            headers: { Authorization: `Bearer ${token}` },
        })
        if (!res.ok) {
            throw new Error(`Failed to list Firestore indexes (${res.status}): ${await res.text()}`)
        }
        const data = await res.json()
        for (const index of data.indexes || []) {
            if (index.state === 'CREATING') {
                creating.push(index.name)
            }
        }
        pageToken = data.nextPageToken || ''
    } while (pageToken)
    return creating
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const main = async () => {
    const maxAttempts = 30
    const pollIntervalMs = 10_000

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        const token = await getAccessToken()
        const creating = await listCreatingIndexes(token)
        if (creating.length === 0) {
            console.log(`All Firestore indexes for ${projectId} are READY.`)
            return
        }
        console.log(`[Attempt ${attempt}/${maxAttempts}] Waiting for ${creating.length} building Firestore index(es)...`)
        if (attempt < maxAttempts) {
            await sleep(pollIntervalMs)
        }
    }

    throw new Error(`Timed out waiting for Firestore indexes on ${projectId} to finish building.`)
}

main().catch((err) => {
    console.error(err)
    process.exit(1)
})
