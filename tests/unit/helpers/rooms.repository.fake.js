class RoomsRepositoryFake {
  constructor(rooms = [{ id: 1, name: 'A101', capacity: 30 }, { id: 2, name: 'B202', capacity: 15 }]) {
    this.rooms = rooms.map(r => ({ ...r }));
  }
  async findById(id) { return this.rooms.find(r => Number(r.id) === Number(id)) || null; }
}
module.exports = RoomsRepositoryFake;
