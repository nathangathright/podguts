# Folds

Two pleated surfaces complete one turn in eight seconds. Blender evaluates 960 poses at 120 fps. The seven letters of Pod Guts, set in Inter Black, pitch, turn, and rise in sequence. Blender renders the moving faces, bevels, and sides into separate color channels. At each pose the ASCII baker moves a band of light across those surfaces and selects their glyphs and ink. The wide composition spans a single line. The portrait composition stacks the words.

The [editable Blender scene](folds.blend) contains the animated folds. The title geometry and its cameras are built by [title.py](title.py). The ASCII baker compares six local samples per cell using Alex Harri’s shape-matching technique. [ASCII rendering](https://alexharri.com/blog/ascii-rendering)

The browser draws the two layers from character-index textures and glyph atlases. A single GPU draw composites the moving type over the folds. Both use the same frame clock. Adjacent scanlines store successive instants of the same row to compress motion. The player selects the pose from elapsed time at each display refresh. The poster and title are also available with reduced motion or JavaScript disabled.

From this directory, with Blender, Python, NumPy, Pillow, SciPy, Menlo and an Inter Black font file installed:

~~~sh
blender -b -P scene.py -- /tmp/pod-guts-folds
blender -b -P title.py -- /tmp/pod-guts-folds "$HOME/Library/Fonts/Inter-Black.otf"
python3 ascii.py /tmp/pod-guts-folds
~~~
