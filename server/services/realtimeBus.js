import EventEmitter from 'events';

/**
 * Real-time event bus for Teacher-Student Chat, Notifications, and Task Updates.
 * Dispatches events to per-user Server-Sent Events (SSE) streams immediately on DB commit.
 */
class RealtimeBus extends EventEmitter {
  constructor() {
    super();
    this.setMaxListeners(200);
    // Map<userId, Set<express.Response>>
    this.clients = new Map();
  }

  addClient(userId, res) {
    if (!this.clients.has(userId)) {
      this.clients.set(userId, new Set());
    }
    this.clients.get(userId).add(res);
  }

  removeClient(userId, res) {
    const set = this.clients.get(userId);
    if (!set) return;
    set.delete(res);
    if (set.size === 0) {
      this.clients.delete(userId);
    }
  }

  emitToUser(userId, eventType, payload) {
    if (!userId) return;
    const set = this.clients.get(String(userId));
    if (!set || set.size === 0) return;

    const frame = `event: ${eventType}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of set) {
      try {
        res.write(frame);
      } catch (_) {
        this.removeClient(String(userId), res);
      }
    }
  }

  emitToUsers(userIds, eventType, payload) {
    const unique = new Set((userIds || []).filter(Boolean).map(String));
    for (const uid of unique) {
      this.emitToUser(uid, eventType, payload);
    }
  }
}

export const realtimeBus = new RealtimeBus();
export default realtimeBus;
