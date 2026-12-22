import { describe, expect, it } from "vitest";
import { parseMultiGameBroadcastPgn } from "./routes.js";

describe("parseMultiGameBroadcastPgn", () => {
  it("extracts exact GM names and moves from multi-game broadcast PGNs", () => {
    const sample = `[Event "Tata Steel Masters 2025"]
[Date "2025.01.20"]
[White "Gukesh, Dommaraju"]
[Black "Praggnanandhaa, R"]
[WhiteElo "2777"]
[BlackElo "2741"]
[Result "1/2-1/2"]

1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 1/2-1/2

[Event "Tata Steel Masters 2025"]
[Date "2025.01.20"]
[White "Carlsen, Magnus"]
[Black "Anand, Viswanathan"]
[Result "1-0"]

1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O 1-0`;

    const games = parseMultiGameBroadcastPgn(sample);
    expect(games).toHaveLength(2);
    expect(games[0].white).toBe("Gukesh, Dommaraju");
    expect(games[0].black).toBe("Praggnanandhaa, R");
    expect(games[1].white).toBe("Carlsen, Magnus");
    expect(games[1].black).toBe("Anand, Viswanathan");
  });
});
