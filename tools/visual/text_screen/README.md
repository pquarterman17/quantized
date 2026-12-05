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
