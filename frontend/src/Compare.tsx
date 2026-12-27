import { type Method, METHOD_KEYS, METHODS, type Plan } from "./api";
import { SceneRow } from "./Scene";

const HOW: Record<Method, string> = {
  manual: "Each truck takes its shortest trip",
  deadline: "The farm closing soonest goes first",
  optimised: "Truck, time and buyer chosen together",
};

/** How many tonnes one drawn bale stands for, so that a field never holds more than two dozen. */
export const tonnesPerBale = (most: number) => [1, 2, 5, 10, 25, 50].find((tonnes) => most / tonnes <= 24) ?? 100;
export const baleKey = (each: number) => `One bale is ${each} ${each === 1 ? "tonne" : "tonnes"} of straw left behind.`;

type Props = { plans: Record<Method, Plan>; method: Method; onChoose: (method: Method) => void };

/** The same day under each plan: a field with the straw left on it, and the figures below. */
export default function Compare({ plans, method, onChoose }: Props) {
  const each = tonnesPerBale(Math.max(...METHOD_KEYS.map((key) => plans[key].uncollected_t)));
  const bales = METHOD_KEYS.map((key) => plans[key].uncollected_t / each);
  return (
    <>
      <SceneRow
        of="fields"
        shape={bales.join()}
        live={{ bales }}
        stands={METHOD_KEYS.map((key) => ({
          key,
          name: METHODS[key],
          big: `${plans[key].uncollected_t.toFixed(1)} t`,
          lines: [
            "left in the field",
            `${plans[key].travel_km.toFixed(1)} km driven${plans[key].km_per_tonne === null ? "" : `, ${plans[key].km_per_tonne.toFixed(2)} km a tonne`}`,
            HOW[key],
          ],
          pressed: method === key,
          onPress: () => onChoose(key),
        }))}
      />
      <p className="key">{baleKey(each)} Press a field to follow that plan down the page.</p>
    </>
  );
}
