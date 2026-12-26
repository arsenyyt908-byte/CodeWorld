import * as library from "linguist-languages";
import { writeFileSync } from "node:fs";
const records = Object.values(library)
  .filter((l) => l.extensions?.length || l.filenames?.length)
  .map((l) => [l.name, l.type, l.extensions || [], l.filenames || []]);
writeFileSync("languages.json", JSON.stringify(records) + "\n");
console.log(
  records.length,
  records.filter((x) => x[1] === "programming").length,
);
