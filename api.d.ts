// `img`: the images kit's global in the investigator's REPL.
// Every position is in the source image's pixels, x right and y down from the top left. A grid cell is a
// column letter and a row number (B3: second column, third row); by default the short side has 5 cells
// and the long side as many as keep them about square, at most 16. Annotated copies, crops, marks and
// sheets are written to the kit's scratch folder and come back as `path`; look at them, not the original.
// A relative path is taken from the calling agent's folder.

type Box = { x: number; y: number; width: number; height: number };
type Region = { cells?: string; box?: string | Box | [number, number, number, number] };
type Grid = { cols?: number; rows?: number };

declare const img: {
  // The kit's folders and the model each kind of look runs on.
  kit(): Promise<{ kitDir: string; scratch: string; callerFolder: string; python: string | null; claude: string; playwright: string | null; looks: Record<"describe" | "compare" | "review", { model: string; effort?: string }>; act: boolean }>;

  // Size, format, mean lightness (L*), its default grid, and what reading it whole would cost a model in tokens.
  info(files: string | string[]): Promise<{ images: { file: string; format: string; mode: string; width: number; height: number; bytes: number; lightness: number; grid: string; tokensIfRead: number }[] }>;

  // A copy with the grid labelled and rulers in source pixels on the top and left, at most 1568 px on the long side; a small image is enlarged up to 4x (shownScale over 1).
  // An image shown under 60% also gets closeUps: up to 6 overlapping pieces that cover it at a larger size, rulers in source pixels.
  grid(file: string, o?: Grid): Promise<{ file: string; width: number; height: number; path: string; cols: number; rows: number; cells: string; shownScale: number; closeUps?: { path: string; cells: string; box: Box; shownScale: number }[] }>;

  // A full-resolution crop of cells or a box, enlarged up to 4x when small, rulers in source pixels. grid: true draws a finer grid on it; contrast: true makes it grey with its contrast stretched, for faint digits.
  crop(file: string, o: Region & Grid & { pad?: number; grid?: boolean; contrast?: boolean }): Promise<{ file: string; region: string; box: Box; cells: string; path: string; enlarged: number }>;

  // Numbered boxes over items you give (any extra fields come back in the legend).
  marks(file: string, items: ({ box: Box } & Record<string, unknown>)[]): Promise<{ path: string; marks: ({ n: number; box: Box; cells: string } & Record<string, unknown>)[] }>;

  // tesseract with each line's box, cells and confidence (0-100). Small images are enlarged, light text on dark inverted.
  ocr(file: string, o?: Region & Grid & { max?: number }): Promise<{ lines: { text: string; box: Box; cells: string; conf: number }[]; lineCount: number; text: string; enlarged: number; inverted: boolean }>;

  // at: points "x,y;x,y" (two give their contrast); find: "#hex" with tolerance (0-441, default 60); a region gives its commonest colours;
  // pair: "#a,#b" gives the WCAG contrast of two colours (file may be null).
  colour(file: string | null, o: Region & Grid & { at?: string | number[][]; find?: string; tolerance?: number; pair?: string | string[] }): Promise<{
    samples?: { at: [number, number]; hex: string; cells: string }[];
    find?: { colour: string; pixels: number; share: number; box?: Box; centre?: [number, number]; cells?: { cell: string; pixels: number }[]; groups?: { box: Box; cells: string; pixels: number }[] };
    region?: { region: string; cells: string; colours: { hex: string; share: number }[]; contrastOfTopTwo?: Contrast };
    contrast?: Contrast;
  }>;

  // Lightness (L*, 0-100) and sharpness (variance of the Laplacian; against-whole under about 0.3 is soft) per region, or per grid cell.
  measure(file: string, o?: Region & Grid & { regions?: (string | Region)[] }): Promise<{
    whole: Measured; regions?: Measured[]; cells?: { cell: string; lightness: number; sharpnessAgainstWhole: number }[]; darkest?: string; lightest?: string; softest?: string;
  }>;

  // How B is shifted against A (edges, phase correlation; whole picture and 8x6 parts) and what still differs once that shift is undone.
  // sure is the match peak in standard deviations (above about 8 is clear). threshold: 0-255, default 40.
  diff(a: string, b: string, o?: { threshold?: number }): Promise<{
    size: string; bScaled: string | null; shift: { dx: number; dy: number; sure: number; says: string }; aligned: boolean;
    partsChecked: number; partsShiftedOtherwise: { part: string; dx: number; dy: number; sure: number; fitOfWholeShift: number }[];
    changedShare: number; regions: { n: number; box: Box; cells: string; pixels: number }[]; path: string;
  }>;

  // Many images (or a folder) folded into one labelled contact sheet.
  sheet(files: string | string[], o?: { cols?: number; max?: number }): Promise<{ path: string; count: number; cols: number; tiles: { n: number; file: string }[] }>;

  // A vision model reads the files (up to 8) through the claude CLI and answers. kind picks the instructions and the model:
  // describe (a question), compare (files[0] reference, files[1] candidate; PASS or FAIL per feature), review (screenshots).
  look(files: string | string[], o?: { question?: string; kind?: "describe" | "compare" | "review" }): Promise<{ answer: string; kind: string; model: string; files: string[]; seconds: number; costUsd: number | null }>;

  // One headless page load (fresh browser, GET only): a screenshot with numbered boxes over links, buttons, fields, headings and images.
  pageMarks(url: string, o?: { width?: number; height?: number; fullPage?: boolean; max?: number }): Promise<{
    url: string; status: number | null; width: number; screenshot: string; path: string; marks: { n: number; role: string; name: string; box: Box; cells: string }[]; more: number; scrollWidth: number; overflowX: boolean;
  }>;

  // A screenshot of a Hyprland monitor (grim) with numbered boxes over the windows of its workspace (hyprctl).
  windowMarks(o?: { monitor?: string }): Promise<{ monitor: string; workspace: number; scale: number; screenshot: string; path: string; marks: { n: number; class: string; title: string; address: string; floating: boolean; focused: boolean; box: Box; cells: string }[] }>;

  // A fresh capture from the kit that makes it: url (browser kit; signedIn: true for the chrome kit), window, region or layer (screens kit), desktop or monitor (grim).
  capture(o: { url?: string; widths?: number[] | string; fullPage?: boolean; signedIn?: boolean; browser?: string; window?: string; region?: string; layer?: string; monitor?: string; desktop?: boolean }): Promise<{ from: string; files: string[]; [k: string]: unknown }>;

  // The newest image files in the folders captures land in.
  recent(o?: { minutes?: number; folder?: string; max?: number }): { minutes: number; images: { file: string; from: string; bytes: number; modified: string }[]; count: number; looked: string[] };

  // Copies a file the kit made to a path the caller names (needs act; refuses an existing file).
  save(from: string, to: string): Promise<{ saved: string; bytes: number }>;
};

type Contrast = { ratio: number; "AA normal text (4.5)": boolean; "AA large text (3)": boolean; "AAA normal text (7)": boolean };
type Measured = { region: string; cells: string; lightness: number; lightnessSpread: number; darkShare: number; lightShare: number; sharpness: number; sharpnessAgainstWhole: number | null };
