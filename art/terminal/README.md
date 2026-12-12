# Page Guts terminal

Open [the Blender scene](terminal.blend) and scrub frames 1–9 to swing the service panel through 113 degrees. The front moulding, keyboard, logic cards, fan, and wire looms are editable geometry.

The ASCII print compares six overlapping regions of each image cell with the same six regions of each printable character. This makes a curved wire pick different glyphs from a straight panel edge, even when both are equally dark. The method follows Alex Harri’s shape-vector approach. Earlier work by Xu, Zhang, and Wong explored matching characters to the line structure of an image. [Harri’s rendering article](https://alexharri.com/blog/ascii-rendering) · [Structure-based ASCII Art](https://ttwong12.github.io/papers/asciiart/asciiart.html)

Dark glass uses reverse-video characters. Vermilion components use a second ink. The plain-text export repeats the match with ordinary characters so it works in an unstyled editor. Phones and tablets use a 78-column print, and larger displays use 124 columns.

To regenerate from this directory, run the commands below with Blender 5 and Python with Pillow, NumPy, and SciPy. The renderer defaults to macOS Menlo. A different monospace font can be passed as its second argument.

~~~sh
blender -b -P scene.py -- /tmp/page-guts-frames
python3 ascii.py /tmp/page-guts-frames
~~~
