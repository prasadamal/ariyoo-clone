import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { collageGrid, MAX_COLLAGE, type CoverPoint } from '../lib/coverLayout';
import { CoverPhoto } from './CoverPhoto';

type Props = {
  /** Pictures in order; 1 to 5 are drawn (one fills the space). */
  uris: string[];
  /** Where each picture sits in its tile. */
  points?: CoverPoint[] | null;
  /** Given: a finger moves each picture in its tile. */
  onMove?: (index: number, point: CoverPoint) => void;
  /** Space between the tiles, in points. */
  gap?: number;
  style?: StyleProp<ViewStyle>;
  /** Redraws the pictures from the cache (see TripCover). */
  imageKey?: string | number;
  /** Draw the pictures at once, with no fade (for a picture that is captured right away). */
  instant?: boolean;
  /** Called as each picture loads or fails (to know when a captured picture is complete). */
  onSettled?: () => void;
  onFailed?: (uri: string) => void;
  /** For a tall space (the 9:16 story picture): the same shapes turned on their side, so tiles stay wide. */
  vertical?: boolean;
};

/**
 * One photo, or a collage of 2 to 5 in the same shapes as the story page and the link card:
 * 2 side by side, 3 one big and two stacked, 4 a 2 x 2 grid, 5 one big and four small.
 * Fills its parent (absolute), so it can sit behind a cover's words.
 */
export function CoverCollage({ uris, points, onMove, gap = 2, style, imageKey, instant, onSettled, onFailed, vertical }: Props) {
  const shown = uris.slice(0, MAX_COLLAGE);
  const flat = collageGrid(shown.length);
  const grid = vertical
    ? { cols: flat.rows, rows: flat.cols, cells: flat.cells.map(c => ({ col: c.row, row: c.col, colSpan: c.rowSpan, rowSpan: c.colSpan })) }
    : flat;
  const half = gap / 2;
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: '#1b1218' }, style]} accessibilityElementsHidden={!onMove} importantForAccessibility={onMove ? 'auto' : 'no-hide-descendants'}>
      {shown.map((uri, i) => {
        const c = grid.cells[i];
        const left = (c.col / grid.cols) * 100;
        const top = (c.row / grid.rows) * 100;
        const width = (c.colSpan / grid.cols) * 100;
        const height = (c.rowSpan / grid.rows) * 100;
        return (
          <View
            key={`${i}-${uri}`}
            style={{
              position: 'absolute',
              left: `${left}%`,
              top: `${top}%`,
              width: `${width}%`,
              height: `${height}%`,
              paddingLeft: c.col > 0 ? half : 0,
              paddingRight: c.col + c.colSpan < grid.cols ? half : 0,
              paddingTop: c.row > 0 ? half : 0,
              paddingBottom: c.row + c.rowSpan < grid.rows ? half : 0,
            }}
          >
            <View style={{ flex: 1, overflow: 'hidden' }}>
              <CoverPhoto uri={uri} point={points?.[i]} onMove={onMove ? p => onMove(i, p) : undefined} imageKey={imageKey} transition={instant ? 0 : 150} onSettled={onSettled} onFailed={onFailed} />
            </View>
          </View>
        );
      })}
    </View>
  );
}
