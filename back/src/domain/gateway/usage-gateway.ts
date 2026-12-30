export interface UsageGateway {
    checkAndIncrementUsage(uid: string, limit: number): Promise<void>
    releaseUsage?(uid: string): Promise<void>
}
