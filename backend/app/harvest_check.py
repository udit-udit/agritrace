"""Does "maturing" really mean a harvest is coming? A check on the same satellite season.

For each image date we take the fields still standing (growing or maturing) and look at
the images of the following days: how many were cut? Two guesses are compared.

    maturing label   only the fields we marked maturing are about to be cut
    calendar guess   a date alone cannot tell fields apart, so every standing field is

The labels on a date use no later image. Later images are used only to see what happened.
The window is 15 days, not 14, because the images are 5 to 15 days apart.

This is not ground truth: "cut" is judged by the same satellite rules, whose thresholds
were chosen after looking at this season.
"""

from datetime import date

from .stages import GROWING, HARVESTED, MATURING, MAX_HAZE, NEXT_CROP, UNKNOWN, load_season, season_stages

WINDOW_DAYS = 15
MIN_MARKED = 30  # fewer maturing fields than this say nothing useful
CUT = (HARVESTED, NEXT_CROP)


def harvest_check(dates, haze, labels) -> list[dict]:
    """One row per date that has enough maturing fields and a clear later image."""
    days = [date.fromisoformat(d) for d in dates]
    rows = []
    for i, day in enumerate(days):
        later = [j for j in range(i + 1, len(days)) if (days[j] - day).days <= WINDOW_DAYS and haze[j] <= MAX_HAZE]
        if not later:
            continue
        marked = marked_cut = standing = standing_cut = 0
        for stages_of_field in labels:
            now = stages_of_field[i]
            if now not in (GROWING, MATURING):
                continue
            after = [stages_of_field[j] for j in later]
            cut = any(stage in CUT for stage in after)
            if not cut and all(stage == UNKNOWN for stage in after):
                continue  # nobody can say what happened to this field
            standing += 1
            standing_cut += cut
            if now == MATURING:
                marked += 1
                marked_cut += cut
        if marked >= MIN_MARKED:
            rows.append({
                "date": dates[i],
                "days": (days[later[-1]] - day).days,
                "marked": marked,
                "marked_cut": marked_cut,
                "standing": standing,
                "standing_cut": standing_cut,
            })
    return rows


def season_check() -> list[dict]:
    season = load_season()
    return harvest_check(season.dates, season.haze, season_stages().values())


def main() -> None:
    print(f"{'date':12}{'days':>5}{'maturing fields cut':>24}{'all standing fields cut':>28}")
    for row in season_check():
        marked = f"{row['marked_cut']}/{row['marked']} = {row['marked_cut'] / row['marked']:.0%}"
        standing = f"{row['standing_cut']}/{row['standing']} = {row['standing_cut'] / row['standing']:.0%}"
        print(f"{row['date']:12}{row['days']:5}{marked:>24}{standing:>28}")


if __name__ == "__main__":
    main()
