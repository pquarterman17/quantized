# Text detector for the screen (canvas fillText + DOM texts)

`detect.mjs` patches the page (init script, nothing in the shipped code) to record every canvas `fillText`/`strokeText` of the current
frame of each canvas with its transform, font and clip, plus the boxes of the DOM texts and legend boxes of the stage. `analyze()` lists:
text on text, text across a plot frame, a legend box over text, and text cut at a clip, canvas or container edge (overlap in px).

    qz --no-browser --port P                # a built app
    node gallery.mjs P tag 1600 1050        # native figures (XY, long titles, Y2, polar, radar, Smith, 13 statistics modes, map, dates)
    node origin.mjs  P Moke.opj tag 1400 900   # every graph of an Origin project of ../test-data/origin
    node aggregate.mjs                      # counts per cause

Counts before any fix (324 figures: 31 native figures in 3 window sizes plus the graphs of 9 Origin projects; 57 with a finding):

| cause | findings | figures |
|---|---|---|
| legend in a panel crosses its frame | 109 | 14 |
| texts on each other, same canvas | 107 | 16 |
| label crosses a plot frame | 37 | 16 |
| legend box over other text | 35 | 14 |
| text cut at canvas/window edge | 28 | 22 |
| text on legend/DOM text | 25 | 12 |
| texts on each other, neighbouring panels | 5 | 4 |

Counts on the same 143 figures (31 native in 3 window sizes plus the graphs of Moke, MnN_Diffusion_PNR, UnpolPlots, XRD), the detector as of the
last commit (it also counts touching texts and the `maxWidth` of a drawn text, so the "after" is the stricter measure):

| cause | before the fixes | after |
|---|---|---|
| texts on each other, one canvas | 102 | 32 |
| legend of a panel crosses its frame | 77 | 22 |
| label crosses a plot frame (Origin text objects, left in place) | 32 | 27 |
| text cut at the canvas or window edge | 28 | 6 |
| legend box over other text | 11 | 8 |
| text on legend text | 9 | 7 |
| neighbouring panels | 1 | 3 |
| findings / figures with a finding | 260 / 40 | 105 / 22 |
