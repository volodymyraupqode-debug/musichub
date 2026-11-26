// Test support: own-authored alphaTex scores for features the MusicXML fixtures do not cover
// (alphaTex is written here; no alphaTab test-data file is used, OQ3).
export const SYNTHETIC_TEX = {
  guitarEffects: String.raw`\title "Guitar effects" \track "Guitar" { instrument 25 } \staff { tabs } \tuning (e4 b3 g3 d3 a2 e2) 3.6{h pm} 5.6{be (custom 0 0 30 4 60 0)} 7.5{sl} 9.5{x g st ac} | 0.1{nh} 12.1{v lr} 2.3{tr (4 16)} 5.4{rf 2} | (0.1 0.2){bu 60} 5.6{sd tp 8 vw} 5.6{su tt} r`,
  percussion: String.raw`\title "Drums" \track "Drums" { instrument percussion } \staff { score } \articulation defaults (42) (92) (91) (93) | (59) (126) (97) (94)`,
  pianoPedalDynamics: String.raw`\title "Piano" \track "Piano" { instrument 0 } \staff { score } \ks (d) C4{dy pppp} D4{dy p} E4 F4 | \spd (0) \spu (0.5) G4 A4{gr bb} B4 C5 D5`,
  tripletFeelTuplets: String.raw`\title "Feel" \track "Piano" { instrument 0 } \staff { score } \tf (triplet8th) C4 D4 E4 F4 | \tf (none) C4.1 | C4.8{tu (5 4)} C4.8{tu (5 4)} C4.8{tu (5 4)} C4.8{tu (5 4)} C4.8{tu (5 4)} C4.4 C4.4`,
  voiceDynamics: String.raw`\title "Voices" \track "Piano" { instrument 0 } \staff { score } \voice C4{dy mp} D4 E4 F4 | G4.1 \voice C3.2 C3.2 | C3.1`,
  clarinet: String.raw`\title "Clarinet" \track "Clarinet" { instrument 71 } \staff { score } \displaytranspose (2) \ks (d) E4 F#4 Gb4 A4 | \ks (eb) F4 G4 Ab4 Bb4`,
} as const;
