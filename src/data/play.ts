/** timed courses run between mapped landmarks; the way there and the gates come from the route planner */
export const DRIVES = [
  { id: 'malls', name: 'Mall to mall', from: 'orion', to: 'gtworld', text: 'Orion Mall to GT World Mall, the whole corridor' },
  { id: 'chord', name: 'Chord Road', from: 'soap-metro', to: 'vijayanagar-metro', text: 'Under the Green Line viaduct, then on to Vijayanagar' },
  { id: 'hills', name: 'Temple hills', from: 'rajkumar-memorial', to: 'iskcon', text: 'Ring Road and Mahalakshmi Layout to Hare Krishna Hill' },
] as const;
/** a flight off the World Trade Center helipad and back; height is metres above whatever stands under the ring */
export const FLIGHTS = [
  { id: 'helipad', name: 'Off the helipad', text: 'Leave the World Trade Center roof, round the temples and land again', pad: [1419, -2227] as [number, number], rings: [['lake', 112], ['iskcon', 24], ['mahalakshmi-metro', 16], ['veeranjaneya', 20], ['nandini', 22], ['guruvayur', 24], ['soap-metro', 18]] as [string, number][] },
] as const;
/** clues for the landmark hunt; every one is answered by the place in landmarks.ts */
export const CLUES: Record<string, string> = {
  orion: 'A mall beside a small lake, opened in 2012.', gateway: 'Towers named from A to M stand where Kirloskar once ran a factory.', wtc: 'Thirty-two floors of green glass with a helipad on the roof.', sheraton: 'Guests sleep here, between a mall and the tallest tower around.', lake: 'A small sheet of water shared by a mall, a tower and hundreds of flats.',
  iskcon: 'Gopurams and a glass-walled hall on a hilltop, opened in 1997.', hkhill: 'The rock that lifts a famous temple above Chord Road.', guruvayur: 'A Kerala deity has a home just north of the hill temple.', 'mahalakshmi-metro': 'The Green Line stop you would use for the hill temple.', 'soap-metro': 'Trains stop beside the 1916 works that makes Mysore Sandal.',
  mahalakshmi: 'A layout of curving streets, west of Chord Road, named after the goddess of wealth.', rajajinagar: 'A suburb planned after 1949 and named after C. Rajagopalachari.', 'rajkumar-road': 'A shopping street that carries the name of Kannada cinema’s biggest star.', 'chord-road': 'The arterial that runs beneath the Green Line.',
  gtworld: 'Four floors of shops and screens at the southern end of the corridor, on Magadi Road.', prasanna: 'One screen, many decades, right beside the southern mall.', 'vijayanagar-metro': 'Purple Line trains stop above rows of city buses.', 'vijayanagar-market': 'Streets of shops with a municipal market hidden underneath.', nandini: 'From the air its streets make rings around a circular park.', 'rajkumar-memorial': 'A film star rests at a studio on the Ring Road.', veeranjaneya: 'A 22-foot Hanuman, cut from one stone, on a hillock.',
};
