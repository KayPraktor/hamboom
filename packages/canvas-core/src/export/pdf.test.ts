import { inflateSync } from "node:zlib";

import { describe, expect, it } from "vitest";

import { encodePdf, type PixelSource } from "./pdf";

/** تصویری که هر پیکسلش از جایش حساب می‌شود، تا جابه‌جاییِ یک بایت هم دیده شود. */
function gradient(width: number, height: number): PixelSource {
  return {
    width,
    height,
    readRows(y, rows) {
      const data = new Uint8ClampedArray(width * rows * 4);
      for (let i = 0; i < width * rows; i++) {
        data.set([(i * 7) % 256, (y * width + i) % 256, 200, 255], i * 4);
      }
      return data;
    },
  };
}

/** jsdom هنوز `Blob.arrayBuffer` ندارد. */
function readBlob(blob: Blob): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(Buffer.from(reader.result as ArrayBuffer));
    reader.onerror = () => reject(new Error("خواندنِ blob شکست خورد"));
    reader.readAsArrayBuffer(blob);
  });
}

async function open(source: PixelSource, options: { title: string; pixelsPerUnit: number }) {
  const blob = await encodePdf(source, options);
  const bytes = await readBlob(blob);
  return { blob, bytes, text: bytes.toString("latin1") };
}

describe("encodePdf", () => {
  it("★ جدولِ xref به جای درستِ هر شیء اشاره می‌کند", async () => {
    const { text } = await open(gradient(40, 30), { title: "بورد", pixelsPerUnit: 1 });
    expect(text.startsWith("%PDF-1.7")).toBe(true);
    const xref = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(text)![1]);
    expect(text.slice(xref, xref + 4)).toBe("xref");
    const offsets = [...text.slice(xref).matchAll(/^(\d{10}) 00000 n /gm)].map((m) => Number(m[1]));
    expect(offsets).toHaveLength(6);
    offsets.forEach((offset, index) => {
      expect(text.slice(offset, offset + 8)).toMatch(new RegExp(`^${index + 1} 0 obj`));
    });
  });

  it("★ پیکسل‌ها بی‌اتلاف برمی‌گردند، حتی وقتی تصویر در چند نوار خوانده می‌شود", async () => {
    const source = gradient(3000, 1400); // بزرگ‌تر از یک نوارِ ۴ مگاپیکسلی
    const { bytes, text } = await open(source, { title: "x", pixelsPerUnit: 1 });
    const header = /\/Subtype\/Image.*?\/Length (\d+)>>stream\n/.exec(text)!;
    const start = header.index + header[0].length;
    const raw = inflateSync(bytes.subarray(start, start + Number(header[1])));
    const stride = 1 + source.width * 3;
    expect(raw).toHaveLength(stride * source.height);
    for (const y of [0, 700, 1333, 1399]) {
      const row = raw.subarray(y * stride, (y + 1) * stride);
      expect(row[0]).toBe(1);
      const rgb = [0, 0, 0];
      for (let x = 0; x < source.width; x++) {
        for (let c = 0; c < 3; c++) rgb[c] = (rgb[c]! + row[1 + x * 3 + c]!) & 255;
      }
      const expected = source.readRows(y, 1).subarray((source.width - 1) * 4);
      expect([rgb[1], rgb[2]]).toEqual([expected[1], expected[2]]);
    }
  });

  it("★ مقیاسِ بیشتر تراکمِ پیکسل را بالا می‌برد، نه اندازه‌ی کاغذ را", async () => {
    const box = async (pixelsPerUnit: number, size: number) =>
      /MediaBox\[0 0 ([\d.]+) ([\d.]+)\]/
        .exec((await open(gradient(size, size), { title: "x", pixelsPerUnit })).text)!
        .slice(1)
        .map(Number);
    expect(await box(1, 100)).toEqual([75, 75]);
    expect(await box(2, 200)).toEqual([75, 75]);
  });

  it("صفحه از بزرگ‌ترین ضلعِ مجازِ PDF (۱۴۴۰۰ نقطه) نمی‌گذرد", async () => {
    const { text } = await open(gradient(30_000, 2), { title: "x", pixelsPerUnit: 1 });
    expect(Number(/MediaBox\[0 0 ([\d.]+)/.exec(text)![1])).toBe(14_400);
  });

  it("عنوانِ فارسی و ایموجی سالم در فایل می‌نشیند", async () => {
    const title = "بوردِ تیم (۱) \\ 🎯";
    const { text } = await open(gradient(2, 2), { title, pixelsPerUnit: 1 });
    const hex = /\/Title<FEFF([0-9a-f]*)>/.exec(text)![1]!;
    expect(Buffer.from(hex, "hex").swap16().toString("utf16le")).toBe(title);
  });

  it("نوعِ فایل PDF است", async () => {
    const { blob } = await open(gradient(2, 2), { title: "x", pixelsPerUnit: 1 });
    expect(blob.type).toBe("application/pdf");
  });
});
