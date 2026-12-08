# Demo product photos

`npm run seed:demo` gives each demo product without an image a generated placeholder (its name on
its category's colour). To use a real photo instead, put it here named after the product's
Indonesian slug, for example `kopi-arabika-gayo.jpg` (`.jpg`, `.jpeg`, `.png` or `.webp`), and
only use photos you have the rights to.

The seed skips products that already have images, so to replace a placeholder, delete the
product's image in the admin (or its `product_images` row) and seed again.
