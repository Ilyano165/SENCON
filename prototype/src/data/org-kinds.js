// Arten von Organisationen – eine Liste für Server und Oberfläche. Die Datenbank führt dieselben Arten in
// der Tabelle org_kinds (Fremdschlüssel); eine neue Art braucht eine Migration und eine Zeile hier.
export const ORG_KIND_LABEL = {
  Unternehmen: 'Unternehmen', Einzelhandel: 'Einzelhandel und lokale Geschäfte', Verein: 'Verein', Schule: 'Schule',
  Kultureinrichtung: 'Kultureinrichtung', Sporteinrichtung: 'Sporteinrichtung', Institution: 'Öffentliche Institution',
  Initiative: 'Initiative', Sonstige: 'Sonstige Organisation',
};
export const ORG_KINDS = Object.keys(ORG_KIND_LABEL);
/** Gewerbliche Arten: eigene Communities nur nach Freigabe durch das CIRUNO-Team */
export const COMMERCIAL_KINDS = new Set(['Unternehmen', 'Einzelhandel']);
