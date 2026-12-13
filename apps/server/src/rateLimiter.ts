export class SocketRateLimiter {
  private readonly timestamps = new Map<string, number[]>();

  constructor(
    private readonly maxEventsPerWindow = 40,
    private readonly windowMs = 5000,
  ) {}

  allow(socketId: string, now = Date.now()): boolean {
    const list = this.timestamps.get(socketId) ?? [];
    const cutoff = now - this.windowMs;
    const recent = list.filter((t) => t > cutoff);
    if (recent.length >= this.maxEventsPerWindow) {
      this.timestamps.set(socketId, recent);
      return false;
    }
    recent.push(now);
    this.timestamps.set(socketId, recent);
    return true;
  }

  clear(socketId: string): void {
    this.timestamps.delete(socketId);
  }
}
