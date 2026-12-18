// Maps the provided reference images (assets/ref) to named art slots.
const base = (import.meta.env?.BASE_URL ?? '/') + 'ref/'

export const ref = {
  coinDragon: base + '9a64b8ea94c737b412413a04b0f7a5df.jpg',   // dragon + Yongzheng coins
  barMetal:   base + '2849d4800f04ed9eed999c71bbeedbee.jpg',   // MetalMark 500 mg gold bar
  tokens:     base + '70aec7cae632591432759410d0515cf1.jpg',   // hex token stacks
  coinPorto:  base + '5127115f74fa18c6e2e237a191210acf.jpg',   // Porto private mint coin
  coinGold:   base + 'e8308d0328788c65f2fa1edf3a5c10be.jpg',   // AzerGold 20 g coin
  scatter:    base + 'daeb145fe3e94b2dac761dc83a12b61c.jpg',   // black cards scatter
  starter:    base + 'af5e8ff0b5f95f9002e8f52cff623967.jpg',   // green gradient card board
  elite:      base + '8473781d0bbf1c7a763ed46164381cf3.jpg',   // world elite navy card
  pair:       base + '82447deb057ecda6b5b463ef041a2a69.jpg',   // gold + black pair
  metal:      base + 'b55e0743309c19de781a2ee0b7f43a70.jpg',   // metal trio
  obsidian:   base + '1d884e110e2f8555b52b853213899ad2.jpg',   // black card between rocks
  walletUi:   base + '22a6d04cb521fcbaeb09ff2c87473064.jpg',   // blue wallet UI
  phone:      base + 'a0e316d3744ac269c2c2513eea30c4b6.jpg',   // phone wallet mockup
  arcade:     base + '22a6d04cb521fcbaeb09ff2c87473064.jpg',   // neon arcade card art (blue wallet card)
}
