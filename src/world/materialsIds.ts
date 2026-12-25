/** ids shared by the data pipeline (build_world.py), the workers and the shaders */
export const M = { Ground: 0, Road: 1, Walk: 2, Grass: 3, Wood: 4, Water: 5, Pitch: 6, Rail: 7, Paved: 8, Dirt: 9, Concrete: 10, Kerb: 11, Barrier: 12 } as const;
export const B = {
  House: 0, Apartment: 1, Commercial: 2, Industrial: 3, Temple: 4, Education: 5, Medical: 6, Office: 7, Roof: 8, Station: 9, Mosque: 10, Church: 11,
  // details added procedurally on top of mapped footprints
  Trim: 20, TankBlack: 21, TankWhite: 22, Solar: 23, Railing: 24, Gopuram: 25, Gold: 26, Awning: 27, Metal: 28, Blade: 29, Board: 30, Goods: 31, Hoarding: 32, Rust: 33, Cloth: 34, Sheet: 35, Leaf: 36,
} as const;
export const BUILDING_TYPE_NAMES = ['House', 'Apartments', 'Commercial', 'Industrial', 'Temple', 'Education', 'Hospital / medical', 'Office / hotel / civic', 'Canopy', 'Station', 'Mosque', 'Church'];
export const HEIGHT_SOURCE = [
  'Height tag in OpenStreetMap', 'Floor count in OpenStreetMap', 'Measured: Google Open Buildings 2.5D (2023)', 'Estimated procedurally (no data)',
];
export const FOOTPRINT_SOURCE = ['OpenStreetMap', 'Google Open Buildings', 'Microsoft ML footprints', 'Overture Maps'];
