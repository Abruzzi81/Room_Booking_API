
class RoomsRepositoryMemory {
  constructor(initialRooms = [
    { id: 1, name: "A101", capacity: 30 },
    { id: 2, name: "B202", capacity: 15 },
    { id: 3, name: "C303", capacity: 50 },
    { id: 4, name: "D404", capacity: 10 }
  ]) {
    this.rooms = initialRooms.map(room => ({ ...room }));
  }

  async findAll() {
    return this.rooms;
  }

  async findById(id) {
    return this.rooms.find(
      room => Number(room.id) === Number(id)
    ) || null;
  }
}

module.exports = RoomsRepositoryMemory;
