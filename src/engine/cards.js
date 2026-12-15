// Original card decks. Effect types are handled in reducer.js (drawAndApply).
export const LUCK = [
  { id: 'luck_01', type: 'gain', amount: 100, text: 'Load-shedding ends early and your shop sells out. Collect 100.' },
  { id: 'luck_02', type: 'pay', amount: 50, text: 'A fuel queue costs you a day of sales. Pay 50.' },
  { id: 'luck_03', type: 'moveTo', pos: 37, text: 'Take a kombi to Victoria Falls. Collect Payday if you pass it.' },
  { id: 'luck_04', type: 'moveTo', pos: 0, text: 'Advance to Payday.' },
  { id: 'luck_05', type: 'pay', amount: 75, text: 'Fined for an overloaded vehicle. Pay 75.' },
  { id: 'luck_06', type: 'moveBack', steps: 3, text: 'The road is closed. Go back 3 spaces.' },
  { id: 'luck_07', type: 'payEach', amount: 40, text: "Your cousin's wedding: pay 40 to each player." },
  { id: 'luck_08', type: 'gain', amount: 150, text: 'A good harvest! Collect 150.' },
  { id: 'luck_09', type: 'getOutCard', text: 'Get out of Lockup free. Keep this card until needed.' },
  { id: 'luck_10', type: 'goToLockup', text: 'Report to the Lockup. Do not pass Payday.' },
  { id: 'luck_11', type: 'repairs', perHouse: 25, perHotel: 100, text: 'Repairs after the rains: pay 25 per house and 100 per hotel.' },
  { id: 'luck_12', type: 'moveTo', pos: 16, text: 'Advance to Mutare for the trade fair. Collect Payday if you pass it.' },
];

export const COMMUNITY = [
  { id: 'comm_01', type: 'gain', amount: 200, text: 'Mukando payout! Collect 200.' },
  { id: 'comm_02', type: 'pay', amount: 150, text: 'School fees are due. Pay 150.' },
  { id: 'comm_03', type: 'collectFromEach', amount: 20, text: 'Your birthday party: collect 20 from every player.' },
  { id: 'comm_04', type: 'gain', amount: 60, text: 'Tax refund. Collect 60.' },
  { id: 'comm_05', type: 'pay', amount: 80, text: "Clinic bill. Pay 80." },
  { id: 'comm_06', type: 'getOutCard', text: 'Get out of Lockup free. Keep this card until needed.' },
  { id: 'comm_07', type: 'gain', amount: 100, text: 'You sell surplus maize. Collect 100.' },
  { id: 'comm_08', type: 'goToLockup', text: 'Go to the Lockup. Do not pass Payday.' },
  { id: 'comm_09', type: 'pay', amount: 50, text: 'Funeral contribution. Pay 50.' },
  { id: 'comm_10', type: 'moveTo', pos: 0, text: 'Advance to Payday.' },
  { id: 'comm_11', type: 'repairs', perHouse: 40, perHotel: 115, text: 'Street repairs: pay 40 per house and 115 per hotel.' },
  { id: 'comm_12', type: 'gain', amount: 75, text: 'Prize at the agricultural show. Collect 75.' },
];

export const DECKS = { luck: LUCK, community: COMMUNITY };
