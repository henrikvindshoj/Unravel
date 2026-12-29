import { test, expect } from "./fixtures";

for (const density of [1, 2]) {
  test.describe("Canvas at " + density + "x", () => {
    test.use({ deviceScaleFactor: density });
    test("keeps the same world region centred across resizes", async ({
      page,
    }) => {
      await page.goto("/vanilla.html");
      const graph = page.getByRole("img", {
        name: "Connection graph, 7 entities",
      });
      async function capture(width: number, height: number) {
        await page.setViewportSize({ width, height });
        await expect(graph).toHaveAttribute("width", String(width * density));
        await expect(graph).toHaveAttribute("height", String(height * density));
        await expect(graph).toHaveCSS("width", width + "px");
        await expect(graph).toHaveCSS("height", height + "px");
        const color = await graph.evaluate((el) => {
          const canvas = el as HTMLCanvasElement;
          return Array.from(
            canvas
              .getContext("2d")!
              .getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data,
          );
        });
        expect(color).toEqual([105, 224, 195, 255]);
        return page.screenshot({
          clip: {
            x: width / 2 - 240,
            y: height / 2 - 48,
            width: 480,
            height: 96,
          },
        });
      }
      const before = await capture(1440, 900);
      const after = await capture(1024, 768);
      // Compare pixels, not PNG encoding. Rasterizers can round antialiased
      // edges slightly differently when the backing surface changes size.
      const difference = await page.evaluate(
        async (images) => {
          const [first, second] = await Promise.all(
            images.map(async (source) => {
              const image = new Image();
              image.src = "data:image/png;base64," + source;
              await image.decode();
              const canvas = document.createElement("canvas");
              canvas.width = image.width;
              canvas.height = image.height;
              const ctx = canvas.getContext("2d")!;
              ctx.drawImage(image, 0, 0);
              return ctx.getImageData(0, 0, image.width, image.height);
            }),
          );
          if (
            !first ||
            !second ||
            first.width !== second.width ||
            first.height !== second.height
          )
            throw new Error("Screenshot dimensions changed");
          let delta = 0;
          for (let i = 0; i < first.data.length; i++)
            delta += Math.abs(first.data[i]! - second.data[i]!);
          return delta / first.data.length;
        },
        [before.toString("base64"), after.toString("base64")],
      );
      expect(difference).toBeLessThan(0.05);
    });
  });
}
