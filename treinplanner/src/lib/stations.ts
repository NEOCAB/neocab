/**
 * Kleine lijst stations op en rond de route Alkmaar – Leiden, voor de
 * keuzelijst in de instellingen. Elke andere geldige NS-stationscode
 * (bv. "UT" voor Utrecht Centraal) kan ook worden ingevuld.
 */
export const STATIONS: { code: string; name: string }[] = [
  { code: 'AMR', name: 'Alkmaar' },
  { code: 'AMRN', name: 'Alkmaar Noord' },
  { code: 'HLO', name: 'Heiloo' },
  { code: 'CAS', name: 'Castricum' },
  { code: 'UTG', name: 'Uitgeest' },
  { code: 'ZD', name: 'Zaandam' },
  { code: 'ASS', name: 'Amsterdam Sloterdijk' },
  { code: 'ASD', name: 'Amsterdam Centraal' },
  { code: 'SHL', name: 'Schiphol Airport' },
  { code: 'HLM', name: 'Haarlem' },
  { code: 'HAD', name: 'Heemstede-Aerdenhout' },
  { code: 'HIL', name: 'Hillegom' },
  { code: 'VH', name: 'Voorhout' },
  { code: 'DVNK', name: 'De Vink' },
  { code: 'LEDN', name: 'Leiden Centraal' },
  { code: 'LDL', name: 'Leiden Lammenschans' },
  { code: 'GVC', name: 'Den Haag Centraal' },
  { code: 'UT', name: 'Utrecht Centraal' },
];

export function stationName(code: string): string {
  return STATIONS.find((s) => s.code === code.toUpperCase())?.name ?? code.toUpperCase();
}
