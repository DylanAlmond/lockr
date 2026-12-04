# Image upload spec

Upload constraints for item and profile icons (F-21). The renderer and the Rust validator use one
set of rules so a stored icon cannot become a network fetch (F-09).

## 1. Accepted input

| | |
|---|---|
| Formats | PNG (`image/png`), JPEG (`image/jpeg`), WebP (`image/webp`) |
| Detected by | `file.type` (browser MIME) and the `accept` attribute on the picker |
| Maximum size | **5 MiB** (5,242,880 bytes) |
| Empty file | rejected |
| SVG, GIF, BMP, HEIC, anything else | rejected before decode |

The size and type checks run **before** `FileReader.readAsDataURL` and before the browser decodes the
image. The 5 MiB bound limits the input the platform decoder and canvas are asked to handle; it is a
deliberate ceiling for a small icon, not a general image editor limit.

## 2. Transform

1. Check `file.type` and `file.size` (`assertUploadAllowed` in `src/util/imageUpload.ts`).
2. Read the file as a data URL.
3. Decode it through `Image`.
4. Draw it onto a 128×128 canvas, scaled to fill the square and centred (the existing behaviour).
5. Re-encode with `canvas.toDataURL('image/png')`.

The canvas re-encode is kept: a polyglot or markup payload never reaches the vault as markup, only as
raster pixels. SVG is not in the accepted list, so the previous rasterise-only defence is now
narrower.

## 3. Output

| | |
|---|---|
| Dimensions | 128 × 128 pixels |
| Format | PNG (`data:image/png;base64,...`) |
| Where stored | The item or profile `icon` field, as a data URL |

The backend validator (`src-tauri/src/icon.rs`) re-checks the stored value on write and load:
a PNG/WebP data URL must decode and match the declared image signature, or the value is rejected
(write) / dropped (load). The renderer guard (`src/util/safeIcon.ts`) accepts only the same forms
before the value reaches `<img :src>`. CSP `img-src 'self' data:` remains the outer network boundary.

## 4. What is not bounded

- **Source dimensions.** A 5 MiB compressed image can decode to a large bitmap. The control is the
  compressed input size, not a pixel-count limit; the output is always 128×128.
- **Animated input.** The accepted formats are decoded to a single raster frame by the platform.
- **The dormant Logo.dev path.** `fetchBrandLogoAsBase64` shares the same type/size guard, but its
  removal is F-26's scope, not this group's.

## 5. Verification

| Check | Covers |
|---|---|
| `static:source-upload-accept` | The documented list and 5 MiB limit exist, `accept` is derived from them, and the guard runs before `readAsDataURL` |
| `renderer:upload-rasterisation` | Oversize and unsupported files reject before decode; an accepted file proceeds to a 128×128 PNG re-encode |
| `rust:icon-scheme` | The backend accepts only decodable PNG/WebP data URLs or app-relative paths, and rejects unsafe values |

`renderer:upload-rasterisation` runs under jsdom, which has no image decoder or canvas rasteriser.
The test mocks the decode/draw boundary and asserts the pipeline contract (ordering, size gate, type
gate, output dimensions/format); it does **not** claim to test real pixel rasterisation.
