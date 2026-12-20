# Round 4: first real use of the Desk build

Gentrit ran `./desk-try.sh --switch` on the real window. Verdict: a good start, not production ready. It feels different from Herdr, not native, and still cheap.

1. Default Herdr behaviors are missing. Opening a tab or a session feels different from stock Herdr.
2. Terminal mode must be the stock Herdr terminal, exactly as in default Herdr. Only clean mode changes the content (the cleaned chat view). Right now the two look nearly the same.
3. Split right and split down do nothing. They must work as in default Herdr.
4. The sidebar animations must slide, as in the browser prototype, not fade.
5. Switching views, layouts or tabs makes the content blink. Very distracting.
6. Icons are off in the pinned row: the title is clipped and the overflow dots are misaligned (r4-icons-off.png).
7. The Agents sidebar looks broken (r4-sidebar-broken.png): an empty space shows a huge "Drag agents here." block, the "0" counts are noisy, and the scrolling is odd. Compare with how stock Herdr and today's gh44-omnia behave.
8. Many default features and settings are gone, such as the bottom bars. The build matched the prototype view, but the defaults Herdr already has must come back.

Direction: distill. Keep everything native Herdr does, and make Desk an addition on top of it, not a replacement.
