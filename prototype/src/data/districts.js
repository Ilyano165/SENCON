// Stadtteile der Pilotstadt (erfundene Beispielstadt). Die Entfernung ist ein Näherungswert vom Stadtzentrum,
// weil es noch keine Geokodierung gibt. Wird im Assistenten und auf dem Server verwendet.
export const DISTRICTS = [
  ['Altstadt', 1.2],
  ['Nordviertel', 2.8],
  ['Südstadt', 3.0],
  ['Am Stadtwald', 2.0],
];
export const districtKm = (name) => DISTRICTS.find(([n]) => n === name)?.[1] ?? null;
