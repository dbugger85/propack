// The starter list: what most families bring. Part of the app, so it works offline.
//
// RULES FOR CHANGING IT
// - Never rename or reuse a key: families' past trips point at it. The name may change freely
// - 'list' only when most families would pack it on that kind of trip; else maybe(...)
// - tests/starter.test.ts checks that the lists stay short enough to be useful
import type { AgeGroup, Category, Climate, Qty, Rule, StarterItem, TripType } from './types.ts'

const all: Rule = {}
const on = (...types: TripType[]): Rule => ({ types })
const when = (...climate: Climate[]): Rule => ({ climate })
const nights = (minNights: number): Rule => ({ minNights })
const maybe = (r: Rule): Rule => ({ ...r, level: 'maybe' })
const swimming: Rule = { swimming: true }
const flying: Rule = { flying: true }
const driving: Rule = { driving: true }
const abroad: Rule = { abroad: true }

const perNight = (n: number, max: number, plus = 0): Qty => ({ n, per: 'night', plus, max })
const each: Qty = { n: 1, per: 'traveller' }

type More = Partial<Pick<StarterItem, 'qty' | 'wash' | 'aliases' | 'needs'>>
/** An item for each person. who: A = adult, C = child, B = baby */
function own(key: string, name: string, category: Category, who: string, rules: Rule[], more: More = {}): StarterItem {
  const ages: Record<string, AgeGroup> = { A: 'adult', C: 'child', B: 'baby' }
  return { key, name, category, scope: 'person', for: [...who].map((w) => ages[w]), rules, ...more }
}
/** One for everybody together */
function shared(key: string, name: string, category: Category, rules: Rule[], more: More = {}): StarterItem {
  return { key, name, category, scope: 'shared', rules, ...more }
}

export const STARTER: StarterItem[] = [
  // ---------- clothes
  own('underwear', 'Underwear', 'clothes', 'AC', [all], { qty: perNight(1, 8, 1), aliases: ['pants', 'briefs', 'boxers'] }),
  own('socks', 'Socks', 'clothes', 'AC', [all], { qty: perNight(1, 7, 1) }),
  own('bra', 'Bras', 'clothes', 'A', [maybe(nights(1))], { qty: perNight(0.34, 3) }),
  own('t-shirt', 'T-shirts', 'clothes', 'AC', [all], { qty: perNight(1, 7), aliases: ['t-shirt', 'tshirts', 'tops'] }),
  own('trousers', 'Trousers', 'clothes', 'AC', [all], { qty: perNight(0.34, 3), aliases: ['jeans', 'pants and trousers'] }),
  own('shorts', 'Shorts', 'clothes', 'AC', [when('warm')], { qty: perNight(0.5, 4) }),
  own('dress-skirt', 'Dress or skirt', 'clothes', 'AC', [maybe(when('warm'))], { qty: perNight(0.34, 3), aliases: ['dress', 'skirt'] }),
  own('sweater', 'Sweater', 'clothes', 'AC', [when('mild', 'cold'), maybe(when('warm'))], { qty: perNight(0.34, 2), aliases: ['jumper', 'hoodie', 'fleece'] }),
  own('pyjamas', 'Pyjamas', 'clothes', 'AC', [nights(1)], { aliases: ['pajamas', 'pjs'] }),
  own('wool-base-layer', 'Wool base layer', 'clothes', 'ACB', [on('ski'), when('cold'), maybe({ types: ['camping', 'cabin'] })], { qty: perNight(0.5, 3), aliases: ['wool underwear', 'thermals', 'long johns'] }),
  own('thick-socks', 'Wool socks', 'clothes', 'ACB', [on('ski', 'cabin'), when('cold'), maybe(on('camping'))], { qty: perNight(0.5, 3), aliases: ['ski socks', 'thick socks'] }),
  own('comfy-clothes', 'Comfy clothes', 'clothes', 'AC', [maybe(on('cabin', 'ski', 'family'))], { aliases: ['joggers', 'sweatpants', 'lounge wear'] }),
  own('swimsuit', 'Swimsuit', 'clothes', 'ACB', [on('beach'), swimming], { aliases: ['swimwear', 'swimming trunks', 'bikini', 'bathing suit'] }),
  own('uv-suit', 'UV swimsuit', 'clothes', 'CB', [on('beach'), maybe({ climate: ['warm'], swimming: true })], { aliases: ['rash vest', 'uv top'] }),
  own('beach-cover', 'Light cover-up', 'clothes', 'A', [maybe(on('beach'))], { aliases: ['kaftan', 'sarong'] }),
  own('nice-outfit', 'Nice outfit', 'clothes', 'AC', [on('city', 'family'), maybe(nights(1))], { aliases: ['shirt', 'party clothes'] }),
  own('belt', 'Belt', 'clothes', 'A', [maybe(all)]),
  own('tights', 'Tights', 'clothes', 'AC', [maybe(when('mild', 'cold'))]),
  own('workout-clothes', 'Workout clothes', 'clothes', 'A', [maybe(nights(2))], { aliases: ['gym clothes', 'running clothes'] }),
  own('team-kit', 'Team kit', 'clothes', 'C', [on('tournament')], { aliases: ['match kit', 'football kit'] }),
  own('tracksuit', 'Tracksuit', 'clothes', 'C', [on('tournament')]),
  own('sports-socks', 'Extra sports socks', 'clothes', 'C', [on('tournament')], { qty: { n: 2, per: 'trip' }, aliases: ['football socks'] }),
  own('bodysuit', 'Bodysuits', 'clothes', 'B', [all], { qty: { n: 2, per: 'day', max: 12 }, aliases: ['bodies', 'vests', 'onesies'] }),
  own('baby-trousers', 'Baby trousers', 'clothes', 'B', [all], { qty: { n: 1, per: 'day', max: 7 }, aliases: ['leggings'] }),
  own('baby-sweater', 'Baby cardigan', 'clothes', 'B', [all], { qty: perNight(0.34, 3, 1) }),
  own('baby-socks', 'Baby socks', 'clothes', 'B', [all], { qty: { n: 1, per: 'day', max: 6 } }),
  own('sleepsuit', 'Sleepsuits', 'clothes', 'B', [nights(1)], { qty: perNight(1, 5), aliases: ['baby pyjamas'] }),
  own('spare-outfit', 'Spare clothes for the journey', 'clothes', 'CB', [flying, maybe(driving)], { aliases: ['change of clothes'] }),

  // ---------- outerwear
  own('light-jacket', 'Light jacket', 'outerwear', 'AC', [when('mild'), maybe(when('warm'))]),
  own('rain-jacket', 'Rain jacket', 'outerwear', 'AC', [on('camping', 'cabin', 'tournament'), maybe(all)], { aliases: ['raincoat', 'waterproof jacket'] }),
  own('rain-trousers', 'Rain trousers', 'outerwear', 'AC', [on('camping'), maybe(on('cabin', 'tournament'))], { aliases: ['waterproof trousers'] }),
  own('warm-jacket', 'Warm jacket', 'outerwear', 'ACB', [
    { types: ['beach', 'city', 'cabin', 'camping', 'tournament', 'family'], climate: ['cold'] }, maybe(on('ski')),
  ], { aliases: ['winter jacket', 'down jacket', 'coat'] }),
  own('ski-jacket-trousers', 'Ski jacket and trousers', 'outerwear', 'AC', [on('ski')], { aliases: ['ski suit', 'ski clothes'] }),
  own('snowsuit', 'Snowsuit', 'outerwear', 'B', [on('ski'), when('cold')]),
  own('hat-gloves', 'Hat and gloves', 'outerwear', 'ACB', [on('ski'), when('cold'), maybe(on('camping', 'cabin'))], { aliases: ['beanie', 'gloves', 'mittens', 'hat'] }),
  own('spare-mittens', 'Spare mittens', 'outerwear', 'C', [on('ski'), maybe(when('cold'))]),
  own('neck-warmer', 'Neck warmer', 'outerwear', 'ACB', [maybe(on('ski')), maybe(when('cold'))], { aliases: ['buff', 'scarf'] }),
  own('sun-hat', 'Sun hat', 'outerwear', 'ACB', [on('beach'), when('warm')], { aliases: ['cap', 'baseball cap'] }),
  own('sunglasses', 'Sunglasses', 'outerwear', 'AC', [on('beach'), when('warm'), maybe(all)]),
  own('baby-hat', 'Thin baby hat', 'outerwear', 'B', [when('mild')]),
  shared('umbrella', 'Umbrella', 'outerwear', [maybe(on('city', 'family'))]),

  // ---------- shoes
  own('everyday-shoes', 'Everyday shoes', 'shoes', 'AC', [on('beach', 'city', 'cabin', 'camping', 'tournament', 'family'), maybe(all)], { aliases: ['trainers', 'sneakers', 'shoes'] }),
  own('sandals', 'Sandals', 'shoes', 'AC', [on('beach'), when('warm')], { aliases: ['flip-flops', 'flip flops'] }),
  own('winter-boots', 'Winter boots', 'shoes', 'AC', [on('ski'), when('cold')]),
  own('hiking-boots', 'Hiking boots', 'shoes', 'AC', [on('camping'), maybe(on('cabin'))], { aliases: ['walking boots'] }),
  own('wellies', 'Wellies', 'shoes', 'C', [maybe(on('camping', 'cabin', 'tournament'))], { aliases: ['rubber boots', 'rain boots'] }),
  own('football-boots', 'Football boots', 'shoes', 'C', [on('tournament')], { aliases: ['cleats'] }),
  own('indoor-shoes', 'Slippers', 'shoes', 'AC', [maybe(on('cabin', 'ski', 'family'))], { aliases: ['indoor shoes'] }),
  own('nice-shoes', 'Nice shoes', 'shoes', 'AC', [maybe(on('city', 'family'))]),
  own('water-shoes', 'Water shoes', 'shoes', 'AC', [maybe(on('beach'))]),
  own('baby-shoes', 'Baby shoes', 'shoes', 'B', [maybe(all)], { aliases: ['booties'] }),

  // ---------- toiletries
  own('toothbrush', 'Toothbrush', 'toiletries', 'AC', [nights(1)]),
  shared('toothpaste', 'Toothpaste', 'toiletries', [nights(1)]),
  own('toiletry-bag', 'Toiletry bag', 'toiletries', 'A', [nights(1)], { aliases: ['wash bag', 'deodorant'] }),
  own('razor', 'Razor', 'toiletries', 'A', [maybe(nights(2))], { aliases: ['shaver'] }),
  own('makeup', 'Make-up', 'toiletries', 'A', [maybe(all)]),
  own('hair-things', 'Hairbrush and hair ties', 'toiletries', 'AC', [maybe(nights(1))], { aliases: ['hairbrush', 'comb'] }),
  own('period-products', 'Period products', 'toiletries', 'A', [maybe(all)], { aliases: ['pads', 'tampons'] }),
  own('contact-lenses', 'Glasses or contact lenses', 'toiletries', 'AC', [maybe(all)], { aliases: ['glasses', 'contact lenses'] }),
  shared('shampoo', 'Shampoo and shower gel', 'toiletries', [{ types: ['cabin', 'camping', 'beach'], minNights: 1 }, maybe(nights(1))], { aliases: ['shampoo', 'shower gel', 'soap'] }),
  shared('sunscreen', 'Sunscreen', 'toiletries', [on('beach', 'ski'), when('warm')], { aliases: ['sun cream', 'suncream'] }),
  shared('after-sun', 'After-sun lotion', 'toiletries', [maybe(on('beach'))]),
  shared('moisturiser', 'Cold cream and lip balm', 'toiletries', [on('ski'), maybe(when('cold'))], { aliases: ['lip balm', 'face cream', 'moisturiser'] }),
  own('towel', 'Towel', 'toiletries', 'ACB', [on('camping'), maybe(on('cabin', 'tournament'))]),
  own('beach-towel', 'Beach towel', 'toiletries', 'AC', [on('beach'), swimming], { aliases: ['swimming towel'] }),
  shared('hairdryer', 'Hairdryer', 'toiletries', [maybe(nights(1))]),
  shared('tissues', 'Tissues', 'toiletries', [maybe(all)]),
  shared('hand-sanitiser', 'Hand sanitiser', 'toiletries', [maybe(all)]),
  shared('nail-scissors', 'Nail scissors and tweezers', 'toiletries', [maybe(nights(3))], { aliases: ['tweezers', 'nail clippers'] }),
  shared('ear-plugs', 'Ear plugs', 'toiletries', [maybe(nights(1))]),

  // ---------- health
  own('medicines', 'Own medicines', 'health', 'ACB', [maybe(all)], { aliases: ['medicine', 'medication', 'prescription medicine', 'inhaler'] }),
  shared('first-aid', 'Plasters and first aid', 'health', [on('camping', 'cabin', 'ski', 'tournament'), maybe(all)], { aliases: ['plasters', 'band-aids', 'first aid kit'] }),
  shared('painkillers', 'Painkillers', 'health', [nights(1)], { aliases: ['paracetamol', 'ibuprofen'] }),
  shared('child-painkillers', 'Painkillers for children', 'health', [nights(1)], { needs: 'child' }),
  shared('baby-painkillers', 'Fever medicine for the baby', 'health', [nights(1)], { needs: 'baby' }),
  shared('thermometer', 'Thermometer', 'health', [maybe(nights(2))]),
  shared('allergy-medicine', 'Allergy medicine', 'health', [maybe(all)], { aliases: ['antihistamine'] }),
  shared('stomach-medicine', 'Stomach medicine', 'health', [maybe(abroad)], { aliases: ['imodium', 'rehydration salts'] }),
  shared('travel-sickness', 'Travel sickness tablets', 'health', [maybe(driving), maybe(flying)]),
  shared('blister-plasters', 'Blister plasters', 'health', [on('ski'), maybe(on('camping', 'city', 'tournament', 'cabin'))]),
  shared('insect-repellent', 'Insect repellent', 'health', [on('camping'), { types: ['cabin'], climate: ['warm'] }, maybe(when('warm'))], { aliases: ['mosquito spray', 'bug spray'] }),
  shared('bite-cream', 'Cream for insect bites', 'health', [maybe(on('camping', 'cabin', 'beach'))]),
  shared('tick-remover', 'Tick remover', 'health', [maybe({ types: ['camping', 'cabin'], climate: ['warm', 'mild'] })]),
  shared('ice-pack', 'Ice pack and sports tape', 'health', [on('tournament')], { aliases: ['sports tape', 'cold spray'] }),

  // ---------- documents and money
  shared('passport', 'Passports', 'documents', [abroad], { qty: each, aliases: ['passport', 'id cards'] }),
  shared('tickets', 'Tickets', 'documents', [flying, maybe(on('city', 'tournament'))], { aliases: ['boarding passes', 'plane tickets'] }),
  own('wallet-cards', 'Wallet and cards', 'documents', 'A', [all], { aliases: ['wallet', 'purse', 'bank card'] }),
  shared('health-card', 'European health card', 'documents', [maybe(abroad)], { aliases: ['ehic'] }),
  shared('insurance', 'Travel insurance details', 'documents', [abroad, maybe(flying)], { aliases: ['travel insurance'] }),
  shared('driving-licence', 'Driving licence', 'documents', [driving], { aliases: ["driver's license", 'driving license'] }),
  shared('car-papers', 'Green card and car papers', 'documents', [maybe({ driving: true, abroad: true })]),
  shared('house-keys', 'Keys for where you stay', 'documents', [on('cabin')], { aliases: ['cabin keys'] }),
  shared('booking', 'Booking details', 'documents', [on('city'), flying, maybe(nights(1))], { aliases: ['hotel booking', 'reservation'] }),
  shared('cash', 'Cash', 'documents', [maybe(abroad), maybe(on('tournament', 'camping'))], { aliases: ['foreign currency'] }),
  shared('visa', 'Visa or entry permit', 'documents', [maybe(abroad)]),
  shared('tournament-papers', 'Match schedule', 'documents', [on('tournament')]),

  // ---------- electronics
  own('phone-charger', 'Phone charger', 'electronics', 'A', [all], { aliases: ['charger', 'mobile charger'] }),
  own('watch-charger', 'Watch charger', 'electronics', 'A', [maybe(nights(1))]),
  own('headphones', 'Headphones', 'electronics', 'AC', [flying, maybe(all)], { aliases: ['earphones', 'airpods'] }),
  shared('power-bank', 'Power bank', 'electronics', [on('camping', 'tournament'), maybe(all)], { aliases: ['battery pack'] }),
  shared('travel-adapter', 'Travel adapter', 'electronics', [maybe(abroad)], { aliases: ['plug adapter'] }),
  shared('tablet', 'Tablet', 'electronics', [maybe(all)], { aliases: ['ipad'] }),
  shared('tablet-charger', 'Tablet charger', 'electronics', [maybe(all)]),
  shared('laptop', 'Laptop and charger', 'electronics', [maybe(all)], { aliases: ['laptop', 'computer'] }),
  shared('camera', 'Camera', 'electronics', [maybe(all)]),
  shared('e-reader', 'E-reader', 'electronics', [maybe(nights(2))], { aliases: ['kindle'] }),
  shared('car-charger', 'Car charger', 'electronics', [maybe(driving)]),
  shared('speaker', 'Speaker', 'electronics', [maybe(on('cabin', 'camping', 'beach'))], { aliases: ['bluetooth speaker'] }),
  shared('extension-lead', 'Extension lead', 'electronics', [maybe(on('cabin', 'camping', 'city'))]),

  // ---------- baby
  own('nappies', 'Nappies', 'baby', 'B', [all], { qty: { n: 6, per: 'day', max: 40 }, wash: false, aliases: ['diapers'] }),
  own('swim-nappies', 'Swim nappies', 'baby', 'B', [on('beach'), swimming], { qty: { n: 1, per: 'day', max: 7 }, wash: false }),
  shared('wet-wipes', 'Wet wipes', 'baby', [all], { needs: 'baby', aliases: ['baby wipes'] }),
  shared('changing-mat', 'Changing mat and nappy bags', 'baby', [all], { needs: 'baby', aliases: ['changing mat', 'nappy bags'] }),
  shared('nappy-cream', 'Nappy cream', 'baby', [all], { needs: 'baby' }),
  own('baby-food', 'Baby food and bottles', 'baby', 'B', [all], { aliases: ['bottles', 'formula', 'baby bottle'] }),
  own('bibs', 'Bibs', 'baby', 'B', [all], { qty: { n: 1, per: 'day', max: 5 } }),
  own('dummies', 'Dummies', 'baby', 'B', [all], { qty: { n: 2, per: 'trip' }, aliases: ['pacifiers', 'soothers'] }),
  own('pushchair', 'Pushchair', 'baby', 'B', [all], { aliases: ['stroller', 'pram', 'buggy'] }),
  shared('baby-carrier', 'Baby carrier', 'baby', [on('camping'), maybe(all)], { needs: 'baby' }),
  own('travel-cot', 'Travel cot', 'baby', 'B', [nights(1)], { aliases: ['baby bed'] }),
  shared('baby-monitor', 'Baby monitor', 'baby', [maybe(nights(1))], { needs: 'baby' }),
  shared('baby-wash', 'Baby bath things', 'baby', [maybe(nights(1))], { needs: 'baby' }),
  shared('high-chair', 'Travel high chair', 'baby', [maybe(nights(1))], { needs: 'baby' }),
  shared('sun-shade', 'Shade for the pushchair', 'baby', [on('beach'), when('warm')], { needs: 'baby' }),

  // ---------- sleep
  own('cuddly-toy', 'Cuddly toy', 'sleep', 'CB', [nights(1)], { aliases: ['teddy', 'teddy bear', 'comforter'] }),
  own('sleeping-bag', 'Sleeping bag', 'sleep', 'ACB', [on('camping'), maybe(on('cabin', 'tournament'))]),
  own('sleeping-mat', 'Sleeping mat', 'sleep', 'ACB', [on('camping'), { types: ['tournament'], minNights: 1 }], { aliases: ['air mattress', 'camping mat'] }),
  own('pillow', 'Pillow', 'sleep', 'AC', [maybe(on('camping', 'tournament', 'cabin'))]),
  own('travel-pillow', 'Travel pillow', 'sleep', 'AC', [maybe(flying), maybe(driving)], { aliases: ['neck pillow'] }),
  own('eye-mask', 'Eye mask', 'sleep', 'A', [maybe(nights(1))], { aliases: ['sleep mask'] }),
  shared('bed-linen', 'Bed linen', 'sleep', [on('cabin')], { qty: each, aliases: ['sheets', 'duvet covers'] }),
  shared('blanket', 'Blanket', 'sleep', [maybe(on('camping', 'beach', 'tournament'))]),
  shared('night-light', 'Night light', 'sleep', [maybe(nights(1))], { needs: 'child' }),

  // ---------- activity gear
  own('skis-poles', 'Skis and poles', 'gear', 'AC', [on('ski')], { aliases: ['skis', 'snowboard', 'ski poles'] }),
  own('ski-boots', 'Ski boots', 'gear', 'AC', [on('ski')]),
  own('ski-helmet', 'Ski helmet', 'gear', 'AC', [on('ski')], { aliases: ['helmet'] }),
  own('ski-goggles', 'Ski goggles', 'gear', 'AC', [on('ski')], { aliases: ['goggles'] }),
  own('back-protector', 'Back protector', 'gear', 'AC', [maybe(on('ski'))]),
  own('hand-warmers', 'Hand warmers', 'gear', 'AC', [maybe(on('ski'))]),
  shared('ski-pass', 'Ski passes', 'gear', [maybe(on('ski'))], { qty: each, aliases: ['ski pass', 'lift pass'] }),
  shared('ski-wax', 'Ski wax and tools', 'gear', [maybe(on('ski'))], { aliases: ['wax'] }),
  shared('sledge', 'Sledge', 'gear', [maybe(on('ski')), maybe({ types: ['cabin'], climate: ['cold'] })], { aliases: ['sled', 'toboggan'] }),
  shared('beach-bag', 'Beach bag', 'gear', [on('beach')]),
  shared('beach-toys', 'Beach toys', 'gear', [on('beach')], { needs: 'child', aliases: ['bucket and spade'] }),
  shared('beach-mat', 'Beach blanket', 'gear', [maybe(on('beach'))]),
  shared('parasol', 'Parasol or beach tent', 'gear', [maybe(on('beach'))], { aliases: ['beach tent', 'beach umbrella'] }),
  shared('snorkel', 'Snorkels and masks', 'gear', [maybe(on('beach'))], { aliases: ['snorkel', 'snorkels'] }),
  shared('lilo', 'Inflatable toys and pump', 'gear', [maybe(on('beach')), maybe(swimming)], { aliases: ['lilo', 'pool toys'] }),
  own('swim-goggles', 'Swim goggles', 'gear', 'C', [on('beach'), swimming]),
  own('armbands', 'Armbands or swim vest', 'gear', 'CB', [maybe(on('beach')), maybe(swimming)], { aliases: ['life jacket', 'swim vest'] }),
  own('shin-guards', 'Shin guards', 'gear', 'C', [on('tournament')]),
  own('sports-bag', 'Sports bag', 'gear', 'C', [on('tournament')]),
  own('mouthguard', 'Mouthguard', 'gear', 'C', [maybe(on('tournament'))]),
  shared('ball', 'Ball', 'gear', [on('tournament'), maybe(on('beach', 'camping', 'cabin', 'family'))], { aliases: ['football'] }),
  shared('folding-chairs', 'Folding chairs', 'gear', [on('camping', 'tournament')], { qty: each, aliases: ['camping chairs'] }),
  own('water-bottle', 'Water bottle', 'gear', 'AC', [on('camping', 'tournament'), maybe(all)], { aliases: ['drinking bottle'] }),
  own('child-backpack', 'Small backpack', 'gear', 'C', [flying, maybe(all)], { aliases: ['backpack', 'rucksack'] }),
  shared('day-backpack', 'Day backpack', 'gear', [on('city', 'ski', 'camping', 'cabin')]),
  shared('tent', 'Tent', 'gear', [on('camping'), maybe(on('tournament'))]),
  shared('tent-pegs', 'Mallet and spare pegs', 'gear', [maybe(on('camping'))]),
  shared('tarp', 'Tarpaulin', 'gear', [maybe(on('camping'))], { aliases: ['tarp'] }),
  shared('camping-table', 'Camping table', 'gear', [maybe(on('camping', 'tournament'))]),
  shared('lantern', 'Lantern', 'gear', [maybe(on('camping', 'cabin'))]),
  shared('head-torch', 'Head torches', 'gear', [on('camping'), maybe(on('cabin', 'ski'))], { qty: { n: 2, per: 'trip' }, aliases: ['torch', 'flashlight', 'head torch', 'headlamp'] }),
  shared('knife', 'Pocket knife', 'gear', [maybe(on('camping', 'cabin'))]),
  shared('fishing-rod', 'Fishing rod', 'gear', [maybe(on('camping', 'cabin'))], { aliases: ['fishing gear'] }),
  shared('map', 'Map and compass', 'gear', [maybe(on('camping', 'cabin'))]),
  shared('bikes', 'Bikes and helmets', 'gear', [maybe({ types: ['cabin', 'camping', 'family'], driving: true })], { aliases: ['bikes', 'bicycles'] }),

  // ---------- food and kitchen
  shared('camping-stove', 'Stove and gas', 'food', [on('camping')], { aliases: ['stove', 'gas', 'trangia'] }),
  shared('pots', 'Pot and frying pan', 'food', [on('camping')], { aliases: ['pots and pans', 'frying pan'] }),
  shared('cutlery-plates', 'Plates, cups and cutlery', 'food', [on('camping')], { qty: each, aliases: ['plates', 'cups', 'cutlery'] }),
  shared('food', 'Food for the stay', 'food', [on('camping', 'cabin')], { aliases: ['groceries'] }),
  shared('cool-box', 'Cool box', 'food', [maybe(on('camping', 'tournament', 'beach', 'cabin'))], { aliases: ['cooler', 'cool bag'] }),
  shared('snacks', 'Snacks for the trip', 'food', [driving, flying, on('tournament')], { aliases: ['snacks'] }),
  shared('coffee', 'Coffee', 'food', [maybe(on('cabin', 'camping', 'ski'))], { aliases: ['tea'] }),
  shared('spices', 'Salt, pepper and oil', 'food', [maybe(on('camping', 'cabin'))], { aliases: ['spices', 'salt'] }),
  shared('matches', 'Matches or lighter', 'food', [on('camping'), maybe(on('cabin'))], { aliases: ['lighter', 'matches'] }),
  shared('firewood', 'Firewood', 'food', [maybe(on('camping', 'cabin'))]),
  shared('washing-up', 'Washing-up liquid and cloth', 'food', [maybe(on('camping', 'cabin'))], { aliases: ['dish soap', 'washing-up liquid'] }),
  shared('tea-towels', 'Tea towels', 'food', [maybe(on('cabin', 'camping'))]),
  shared('kitchen-roll', 'Kitchen roll', 'food', [maybe(on('cabin', 'camping', 'tournament'))], { aliases: ['paper towels'] }),
  shared('bin-bags', 'Bin bags', 'food', [maybe(on('camping', 'cabin'))], { aliases: ['rubbish bags', 'trash bags'] }),
  shared('thermos', 'Thermos', 'food', [maybe(on('ski', 'cabin', 'camping', 'tournament'))], { aliases: ['flask'] }),
  shared('lunch-boxes', 'Lunch boxes', 'food', [maybe(on('ski', 'cabin', 'camping', 'tournament'))], { aliases: ['lunch box'] }),
  shared('bottle-opener', 'Bottle opener and corkscrew', 'food', [maybe(on('cabin', 'camping', 'beach'))], { aliases: ['corkscrew'] }),
  shared('chewing-gum', 'Chewing gum or sweets for the flight', 'food', [maybe(flying)], { aliases: ['chewing gum'] }),

  // ---------- entertainment
  own('book', 'Book', 'fun', 'AC', [maybe(nights(1))], { aliases: ['books'] }),
  shared('board-games', 'Board games or cards', 'fun', [on('cabin'), maybe(nights(1))], { aliases: ['board games', 'cards', 'playing cards'] }),
  shared('travel-games', 'Colouring things and travel games', 'fun', [flying, driving], { needs: 'child', aliases: ['colouring book', 'crayons'] }),
  own('favourite-toys', 'A few toys', 'fun', 'CB', [maybe(nights(1))], { aliases: ['toys'] }),
  own('homework', 'Homework', 'fun', 'C', [maybe(nights(3))], { aliases: ['school books'] }),
  shared('downloads', 'Films downloaded for the journey', 'fun', [maybe(flying), maybe(driving)]),

  // ---------- other
  shared('gift', 'Gift for the hosts', 'other', [on('family')], { aliases: ['present', 'gifts', 'presents'] }),
  shared('laundry-bag', 'Bag for dirty clothes', 'other', [nights(2)], { aliases: ['laundry bag'] }),
  shared('laundry-soap', 'Washing powder', 'other', [maybe({ minNights: 4 })], { aliases: ['detergent'] }),
  shared('plastic-bags', 'Plastic bags for wet things', 'other', [on('beach', 'tournament'), swimming, maybe(all)], { aliases: ['plastic bags', 'wet bag'] }),
  shared('car-seat', 'Child car seats', 'other', [{ driving: true }, maybe(flying)], { needs: 'child', aliases: ['car seat', 'booster seat'] }),
  shared('baby-car-seat', 'Baby car seat', 'other', [{ driving: true }, maybe(flying)], { needs: 'baby' }),
  shared('sewing-kit', 'Sewing kit and safety pins', 'other', [maybe(nights(3))]),
  shared('duct-tape', 'Duct tape', 'other', [maybe(on('camping', 'cabin'))]),
  shared('clothes-line', 'Clothes line and pegs', 'other', [maybe(on('camping', 'beach'))]),
  shared('pen', 'Pen', 'other', [maybe(flying)]),
  shared('luggage-tags', 'Luggage tags', 'other', [maybe(flying)]),
  shared('snow-shovel', 'Snow shovel and ice scraper', 'other', [maybe({ driving: true, climate: ['cold'] })], { aliases: ['ice scraper'] }),
]
