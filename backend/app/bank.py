"""The straw bank's stock through one day. All figures are invented.

    stock after a block = stock before + straw in - straw out

The order matters. Straw leaves at the end of a block, so whatever arrives during a
block has to fit on top of what is already there.
"""

CAPACITY_KG = 60_000
START_KG = 48_000
OUT_KG = {1: 6000, 2: 6000, 3: 6000, 4: 0}  # sent on at the end of each block


def room_by_block() -> tuple[int, ...]:
    """The most that may have arrived, in total, by each block."""
    room, gone = [], 0
    for block in sorted(OUT_KG):
        room.append(CAPACITY_KG - START_KG + gone)
        gone += OUT_KG[block]
    return tuple(room)


def ledger(arrivals_kg: dict[int, int]) -> list[dict]:
    """Stock block by block, with the fullest it gets before the outgoing load leaves."""
    stock, rows = START_KG, []
    for block in sorted(OUT_KG):
        arriving = arrivals_kg.get(block, 0)
        fullest = stock + arriving
        stock = fullest - OUT_KG[block]
        rows.append({
            "block": block,
            "in_t": arriving / 1000,
            "out_t": OUT_KG[block] / 1000,
            "fullest_t": fullest / 1000,
            "stock_t": stock / 1000,
        })
    return rows
