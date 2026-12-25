# Mutate

An endless stream of visuals that you steer by choosing. Yours is in the middle, with eight mutations around it.

Start it with `Mutate.cmd`. The black window shows the address for your phone, which has to be on the same Wi-Fi.

| Do this | To |
|---|---|
| Tap one of the eight | Go on from it |
| Swipe up, or the two arrows | See eight others |
| Swipe down | Go one step back |
| Double tap any of them | Save it. Double tap again to take it out |
| Hold any of them | See it on the whole screen, save it or get it as a picture. Tap to go back |
| Tap a small picture below | Go back to that step and branch from there |
| The heart | Switch between your path and what you saved |

On a computer: 1 to 9 choose, O shows others, Backspace goes back, Esc closes the whole screen.

## The eight
In a random order each time: four stay close to yours, two jump towards your taste, two are wild and ignore your taste.

## How it works
- `src/blocks.js`: the 54 blocks of shader (folds, forms, meetings, colours, echoes) and 8 finishes. To add one, write it there. Everything else picks it up.
- `src/recipe.js`: a visual is a recipe of blocks. Makes, mutates and mixes them, and turns one into a shader.
- `src/judge.js`: draws each new visual small and unseen. Throws away black, flat, noisy and fast-flashing ones.
- `src/taste.js`: learns from what you take and what you leave.
- `src/round.js`: finds the eight, and prepares the next ones while you look. `src/gpu.js` draws, `src/main.js` is the screen. It also shares out what the graphics card can do, so heavy visuals get a little less sharp instead of slow.
- `tests/sheet.html` and `tests/robot.html`: a contact sheet, and robots that check the taste.

Your path, what you saved and your taste stay in the browser you use. The phone and the computer each have their own.

The filter catches most fast flashing, but not everything. Careful if you are sensitive to flashing light.
