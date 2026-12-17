import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ACCEPTED_IMAGE_TYPES,
  MAX_UPLOAD_BYTES,
  OUTPUT_ICON_SIZE,
  processImageToBase64
} from '../../src/util/imageUpload';

// renderer:upload-rasterisation - the upload pipeline rejects an oversize or
// unsupported file before decoding, and re-encodes an accepted image to a
// 128x128 PNG data URL.
//
// jsdom has no image decoder or canvas rasteriser, so the decode/draw/re-encode
// boundary is mocked. This test covers the pipeline contract (ordering, size
// gate, type gate, output format and dimensions), not real pixel output.

const OUTPUT = 'data:image/png;base64,iVBORw0KGgo=';

class FakeFileReader {
  result: string | null = null;
  onload: ((event: { target: FakeFileReader }) => void) | null = null;
  onerror: (() => void) | null = null;

  readAsDataURL(_file: File) {
    this.result = 'data:image/png;base64,c291cmNl';
    queueMicrotask(() => this.onload?.({ target: this }));
  }
}

class FakeImage {
  width = 64;
  height = 64;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;

  set src(_value: string) {
    queueMicrotask(() => this.onload?.());
  }
}

const drawImage = vi.fn();
const toDataURL = vi.fn(() => OUTPUT);

beforeEach(() => {
  vi.stubGlobal('FileReader', FakeFileReader);
  vi.stubGlobal('Image', FakeImage);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(toDataURL);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  drawImage.mockClear();
  toDataURL.mockClear();
});

function fileOf(type: string, size: number): File {
  return { type, size } as File;
}

describe('renderer:upload-rasterisation', () => {
  it('rejects an oversize file before any decode', async () => {
    const read = vi.spyOn(FakeFileReader.prototype, 'readAsDataURL');

    await expect(
      processImageToBase64(fileOf('image/png', MAX_UPLOAD_BYTES + 1))
    ).rejects.toMatchObject({
      code: 'file.too_large',
      params: { max: MAX_UPLOAD_BYTES }
    });

    expect(read).not.toHaveBeenCalled();
    expect(drawImage).not.toHaveBeenCalled();
  });

  it('rejects an unsupported file type before any decode', async () => {
    const read = vi.spyOn(FakeFileReader.prototype, 'readAsDataURL');

    await expect(
      processImageToBase64(fileOf('image/svg+xml', 1024))
    ).rejects.toMatchObject({ code: 'file.not_image', params: {} });

    expect(read).not.toHaveBeenCalled();
  });

  it('rejects an empty file before any decode with a local code', async () => {
    const read = vi.spyOn(FakeFileReader.prototype, 'readAsDataURL');

    await expect(
      processImageToBase64(fileOf('image/png', 0))
    ).rejects.toMatchObject({ code: 'file.empty', params: {} });

    expect(read).not.toHaveBeenCalled();
  });

  it('accepts the documented image types', () => {
    expect([...ACCEPTED_IMAGE_TYPES]).toEqual([
      'image/png',
      'image/jpeg',
      'image/webp'
    ]);
  });

  it('re-encodes an accepted image to a 128x128 PNG data URL', async () => {
    const result = await processImageToBase64(fileOf('image/png', 2048));

    expect(result).toBe(OUTPUT);
    expect(OUTPUT_ICON_SIZE).toBe(128);
    expect(drawImage).toHaveBeenCalledOnce();
    const [, x, y, width, height] = drawImage.mock.calls[0];
    expect({ x, y, width, height }).toEqual({ x: 0, y: 0, width: 128, height: 128 });
    expect(toDataURL).toHaveBeenCalledWith('image/png');
  });
});
