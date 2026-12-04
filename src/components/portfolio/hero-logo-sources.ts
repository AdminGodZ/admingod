// The hero logo's image files. The hero shows the logo in one of two places
// depending on the screen's width, and in a light- or dark-theme variant, so
// there are four logos and a visitor should only ever download one of them.
// hero-logo.astro renders the images and hero-logo-preload.astro starts the
// download of the right one; both read the files from here so they agree on
// the exact URLs.
import { getImage } from "astro:assets";
import darkLogo from "@/assets/admingod_dark_transparent.png";
import whiteLogo from "@/assets/admingod_white_transparent.png";

export const heroLogoPlacements = {
  // Beside the text on wide screens.
  wide: {
    shownMedia: "(width >= 64rem)",
    hiddenMedia: "(width < 64rem)",
    width: 900,
    widths: [640, 750, 828, 900, 1080, 1254],
    sizes: "min(44vw, 880px)",
  },
  // Below the text on narrow screens.
  narrow: {
    shownMedia: "(width < 64rem)",
    hiddenMedia: "(width >= 64rem)",
    width: 760,
    widths: [640, 750, 760, 828, 1080, 1254],
    sizes: "min(100vw - 2.5rem, 560px)",
  },
};

export type HeroLogoPlacement = keyof typeof heroLogoPlacements;

// Each logo as AVIF, about a quarter of the WebP's size, with the WebP as
// the fallback. The dark logo is the one shown on the light theme.
export async function heroLogoImages(placement: HeroLogoPlacement) {
  const { width, widths } = heroLogoPlacements[placement];

  const variant = async (src: ImageMetadata) => {
    const options = { src, width, height: width, widths };

    return {
      avif: await getImage({ ...options, format: "avif", quality: 60 }),
      webp: await getImage(options),
    };
  };

  return { light: await variant(darkLogo), dark: await variant(whiteLogo) };
}
