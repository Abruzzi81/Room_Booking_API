const EventEmitter = require('node:events');

class SafeEventBus extends EventEmitter {
  async publish(eventType, payload) {
    // Oczekujemy na listenery, ale błąd jednego nie blokuje pozostałych
    // ani nie propaguje się do obsługi żądania HTTP.
    const listeners = this.listeners(eventType);
    await Promise.all(listeners.map(async (listener) => {
      try {
        await listener(payload);
      } catch (error) {
        console.error(`[event-bus] listener error for ${eventType}:`, error);
      }
    }));
  }
}

module.exports = new SafeEventBus();
