// C-795: how large CHAT's words may grow, and the room a message's last line needs. Plain code: server/test/chatdraw.test.ts runs it.

/** how many times its usual size CHAT's words grow, at most: its messages, its box and its meeting alike (the app's other words stop at 1.2) */
export const GROWS_TO = 2;

/** Padding under a message's words, so that iOS draws the last line wherever the message is. iOS lays words out in their frame less
 *  its padding, and leaves out a last line that is a ten-thousandth of a point too tall for it. The words are a whole number of
 *  pixels tall, so there is nothing to spare, and the frame's two edges are 32-bit floats, rounded to the pixel and subtracted: far
 *  down, that loses more. A whole pixel more would be taken off again. HALF a pixel makes the height never a whole number, and then Yoga
 *  (PixelGrid.cpp) takes the top down and the bottom up: the frame is always the words and a pixel or more, and, less this half, half
 *  a pixel is spare: at any offset, and at any text size, for the words are rounded to whole pixels first whatever it is. */
export const lastLineRoom = (os: string, dotsAPoint: number): number => (os === "ios" ? 0.5 / dotsAPoint : 0);
