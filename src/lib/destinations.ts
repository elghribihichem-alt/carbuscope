/**
 * Les destinations que les régies écrivent sur leurs faces (« direction La Marsa »), avec une position approchée, à quelques centaines de mètres.
 * Elles servent seulement à choisir, entre les deux sens d'une route, celui qui rapproche de la destination. Un nom ambigu (« Route X », « GP9 ») n'y est pas.
 */
import type { Point } from './stations-carte'

const LIEUX: Record<string, Point> = {
  'tunis': [10.181, 36.800], 'la marsa': [10.324, 36.878], 'gammarth': [10.305, 36.917], 'sidi bou': [10.347, 36.870], 'le kram': [10.316, 36.832], 'kram': [10.316, 36.832], 'la goulette': [10.305, 36.818],
  'aeroport': [10.217, 36.846], 'lac 1': [10.238, 36.835], 'lac i': [10.238, 36.835], 'lac 2': [10.275, 36.845], 'lac ii': [10.275, 36.845], 'aouina': [10.255, 36.857], 'laouina': [10.255, 36.857], 'charguia': [10.205, 36.846], 'ain zaghouan': [10.290, 36.857], 'jardins de carthage': [10.305, 36.850], 'soukra': [10.243, 36.879],
  'ariana': [10.193, 36.862], 'menzah': [10.168, 36.840], 'manar': [10.145, 36.838], 'ennasr': [10.160, 36.858], 'ennaser': [10.160, 36.858], 'geant': [10.124, 36.900], 'bizerte': [9.870, 37.270],
  'bardo': [10.137, 36.809], 'saadoun': [10.160, 36.808], 'rabta': [10.153, 36.803], 'pasteur': [10.174, 36.819], 'belvedere': [10.172, 36.823], 'moncef bey': [10.192, 36.792], 'jbel jloud': [10.205, 36.775],
  'sortie sud de tunis': [10.205, 36.735], 'megrine': [10.235, 36.770], 'ben arous': [10.230, 36.750], 'mourouj': [10.205, 36.735], 'rades': [10.275, 36.768], 'boumhel': [10.300, 36.733], 'hammam-lif': [10.334, 36.729], 'banlieue sud': [10.334, 36.729], 'mornag': [10.288, 36.680],
  'hammamet': [10.615, 36.395], 'yasmine hammamet': [10.545, 36.373], 'nabeul': [10.735, 36.455], 'kantaoui': [10.597, 35.893], 'khzema': [10.617, 35.850], 'sousse centre': [10.638, 35.827],
}
const NOMS = Object.keys(LIEUX).sort((a, b) => b.length - a.length)
const cle = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’`]/g, "'")
/** Les lieux reconnus dans une direction. Ce qui suit « niveau », « en face » ou « à 100 m » décrit l'emplacement, pas la destination. */
export function destinationsDe(direction: string, gouvernorat: string): { nom: string; point: Point }[] {
  let reste = cle(direction).split(/\bniveau\b|\ben face\b|\ba \d+ ?m\b|\bvisible\b/)[0]
  const trouves: { nom: string; point: Point }[] = []
  for (const nom of NOMS) if (new RegExp(`(^|[^a-z0-9])${nom}($|[^a-z0-9])`).test(reste)) { trouves.push({ nom, point: LIEUX[nom] }); reste = reste.replace(nom, ' ') }
  if (!trouves.length && gouvernorat === 'TN-11' && /centre[ -]ville/.test(reste)) trouves.push({ nom: 'tunis', point: LIEUX.tunis })
  return trouves
}
