/**
 * Coordinates come from the mapped feature named in `src` (OSM type+id unless stated), never typed in by eye.
 * tests/geo.mjs re-derives each one from the built dataset.
 */
export interface Landmark {
  id: string; name: string; kind: string; lat: number; lon: number; src: string;
  /** suggested viewing distance and height in metres */
  r: number; h: number; blurb: string;
  model: 'custom' | 'mapped' | 'area';
}
export const LANDMARKS: Landmark[] = [
  { id: 'orion', name: 'Orion Mall', kind: 'Shopping mall', lat: 13.01099, lon: 77.55512, src: 'w133117494', r: 190, h: 75, model: 'custom', blurb: 'Lakeside mall at Brigade Gateway, on Dr. Rajkumar Road. Opened in 2012.' },
  { id: 'gateway', name: 'Brigade Gateway', kind: 'Integrated enclave', lat: 13.01072, lon: 77.55699, src: 'w133117493', r: 340, h: 170, model: 'mapped', blurb: 'Residential blocks A to M around the lake, built on the former Kirloskar factory land.' },
  { id: 'wtc', name: 'World Trade Center Bengaluru', kind: 'Office tower', lat: 13.01231, lon: 77.55621, src: 'w149418884', r: 260, h: 110, model: 'custom', blurb: 'A 128 m, 32-floor office tower, for some years the tallest in South India.' },
  { id: 'sheraton', name: 'Sheraton Grand Bengaluru', kind: 'Hotel', lat: 13.01261, lon: 77.55515, src: 'w1206599927', r: 190, h: 70, model: 'custom', blurb: 'Hotel tower on a four-floor podium between Orion Mall and the World Trade Center.' },
  { id: 'lake', name: 'Brigade Gateway Lake', kind: 'Lake', lat: 13.01146, lon: 77.55608, src: 'w149418899', r: 130, h: 45, model: 'mapped', blurb: 'The small lake and promenade shared by the mall, the tower and the residences.' },
  { id: 'iskcon', name: 'ISKCON Sri Radha Krishna Temple', kind: 'Temple', lat: 13.01010, lon: 77.55112, src: 'r3307038', r: 170, h: 60, model: 'custom', blurb: 'Hilltop temple complex inaugurated in 1997, combining Dravidian gopurams with a glass-walled hall.' },
  { id: 'hkhill', name: 'Hare Krishna Hill', kind: 'Hill', lat: 13.00972, lon: 77.55137, src: 'n11799833197', r: 300, h: 110, model: 'mapped', blurb: 'The rocky rise on Chord Road that carries the ISKCON temple.' },
  { id: 'guruvayur', name: 'Guruvayur Temple', kind: 'Temple', lat: 13.01195, lon: 77.55100, src: 'w347055047', r: 90, h: 35, model: 'mapped', blurb: 'Guruvayurappan temple just north of Hare Krishna Hill.' },
  { id: 'mahalakshmi-metro', name: 'Mahalakshmi Metro Station', kind: 'Metro, Green Line', lat: 13.00805, lon: 77.54881, src: 'n6410706691', r: 130, h: 45, model: 'custom', blurb: 'Elevated Green Line station over Chord Road, closest to ISKCON.' },
  { id: 'soap-metro', name: 'Sandal Soap Factory Metro Station', kind: 'Metro, Green Line', lat: 13.01465, lon: 77.55398, src: 'n6410706692', r: 130, h: 45, model: 'custom', blurb: 'Elevated Green Line station beside the 1916 Government Soap Factory, home of Mysore Sandal Soap.' },
  { id: 'mahalakshmi', name: 'Mahalakshmi Layout', kind: 'Neighbourhood', lat: 13.01190, lon: 77.54406, src: 'n446796177', r: 420, h: 190, model: 'area', blurb: 'Residential layout west of Chord Road, laid out on a curving street plan.' },
  { id: 'rajajinagar', name: 'Rajajinagar', kind: 'Neighbourhood', lat: 13.00052, lon: 77.54966, src: 'n6410706690', r: 520, h: 230, model: 'area', blurb: 'Planned after 1949 as an industrial and residential suburb, named after C. Rajagopalachari.' },
  { id: 'rajkumar-road', name: 'Dr. Rajkumar Road', kind: 'Road', lat: 12.99937, lon: 77.55274, src: 'road:Dr Rajkumar Road', r: 220, h: 80, model: 'mapped', blurb: 'The main north to south shopping street of Rajajinagar, named after the film actor.' },
  { id: 'chord-road', name: 'Chord Road', kind: 'Road', lat: 13.00200, lon: 77.54944, src: 'road:Chord Road', r: 240, h: 85, model: 'mapped', blurb: 'West of Chord Road, the arterial that carries the Green Line viaduct.' },
  { id: 'gtworld', name: 'GT World Mall', kind: 'Shopping mall', lat: 12.97353, lon: 77.55172, src: 'w323810985', r: 160, h: 60, model: 'custom', blurb: 'Four-floor mall and multiplex on Magadi Road, the southern end of the corridor.' },
  { id: 'prasanna', name: 'Prasanna Theatre', kind: 'Cinema', lat: 12.97420, lon: 77.55207, src: 'place:Prasanna Theatre', r: 120, h: 45, model: 'mapped', blurb: 'Long-running single-screen cinema on Magadi Road, beside GT World Mall.' },
  { id: 'vijayanagar-metro', name: 'Vijayanagar Metro Station', kind: 'Metro, Purple Line', lat: 12.97096, lon: 77.53740, src: 'n6400857562', r: 140, h: 50, model: 'custom', blurb: 'Elevated Purple Line station above the Vijayanagar bus stands.' },
  { id: 'vijayanagar-market', name: 'Vijayanagar commercial streets', kind: 'Shopping streets', lat: 12.97177, lon: 77.53771, src: 'w1311159734', r: 170, h: 60, model: 'mapped', blurb: 'Shopping streets above and around the Sri Krishnadevaraya Palike Bazaar, the underground municipal market.' },
  { id: 'nandini', name: 'Nandini Layout', kind: 'Neighbourhood', lat: 13.01144, lon: 77.53669, src: 'w94441458', r: 480, h: 230, model: 'area', blurb: 'Known from the air for its rings of streets around Circular Park.' },
  { id: 'rajkumar-memorial', name: 'Dr. Rajkumar Memorial', kind: 'Memorial', lat: 13.01881, lon: 77.53263, src: 'n4918220798', r: 130, h: 45, model: 'mapped', blurb: 'Memorial to the Kannada film star at Kanteerava Studios on the Ring Road.' },
  { id: 'veeranjaneya', name: 'Prasanna Veeranjaneya Temple', kind: 'Temple', lat: 13.00898, lon: 77.54665, src: 'w1160675960', r: 110, h: 45, model: 'custom', blurb: 'Hanuman temple on the Mahalakshmi Layout hillock, with a 22 ft monolithic idol.' },
];
export const landmarkById = (id: string) => LANDMARKS.find((l) => l.id === id);
