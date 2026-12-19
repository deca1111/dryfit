// Text shown in the side panel when a part or a wire is clicked.
export const INFO = {
  board: {
    title: 'Carte perforée',
    sub: 'La carte mère maison, pastilles au pas de 2,54 mm',
    rows: [
      ['Rôle', 'Tout s’y retrouve : l’ESP, le connecteur de l’écran, celui du capteur, le pont diviseur et les pastilles d’alimentation et du bouton.'],
      ['Liaisons', 'Dessous, par ponts de soudure, fil nu pour les rails (3,3 V et masse) et petits fils isolés pour le reste.'],
      ['Taille', '70 × 50 mm, sur 4 entretoises en laiton.'],
    ],
    tip: 'Active « Rayons X » dans la barre du bas pour voir le câblage sous la carte.',
  },
  esp: {
    title: 'ESP32-C3 Super Mini',
    sub: 'Le cerveau (22,5 × 18 mm)',
    rows: [
      ['Rôle', 'Se réveille, lit le capteur, met l’écran à jour puis repart en sommeil profond (~5 µA).'],
      ['Écran (SPI)', 'SCK 4 · MOSI 6 · CS 7 · DC 1 · RST 3 · BUSY 10'],
      ['Capteur (I²C)', 'SDA 20 · SCL 21'],
      ['Autres', 'Batterie sur GPIO0 (ADC) · bouton sur GPIO5'],
      ['Montage', 'Posé sur 2 barrettes femelles 1×8 : il reste amovible.'],
    ],
    tip: 'La LED bleue est sur GPIO8, active à l’état bas : on écrit LOW pour l’allumer. Elle s’allume ici à chaque réveil.',
  },
  divider: {
    title: 'Pont diviseur 2 × 1 MΩ + 100 nF',
    sub: 'Pour mesurer la batterie',
    rows: [
      ['Rôle', 'Divise la tension de l’accu par 2 (4,2 V → 2,1 V), une valeur que l’ADC du C3 sait lire.'],
      ['Pourquoi 1 MΩ', 'Il fuit en permanence ~2 µA seulement. Avec 10 kΩ on perdrait 200 µA, plus que tout le sommeil profond.'],
      ['Le condensateur', 'Une petite réserve qui stabilise la lecture malgré les fortes résistances.'],
    ],
    tip: 'Le code lit GPIO0, multiplie par 2 et en déduit les barres de batterie.',
  },
  screen: {
    title: 'Écran e-paper WeAct 2,9″',
    sub: 'Noir / blanc / rouge, 296 × 128 px',
    rows: [
      ['Rôle', 'Affiche les mesures. Il ne consomme rien pour garder l’image : elle reste même batterie débranchée.'],
      ['Câble', 'Nappe 8 fils : connecteur JST verrouillable côté écran, Dupont femelles côté carte, sur une barrette mâle 1×8.'],
      ['Ordre', 'BUSY · RES · D/C · CS · SCL · SDA · GND · VCC'],
    ],
    tip: 'Un rafraîchissement 3 couleurs dure ~15 s et clignote : c’est normal, les particules rouges sont plus lentes. Regarde en vitesse ×1.',
  },
  sensor: {
    title: 'Capteur AHT20 + BMP280',
    sub: 'Température, humidité, pression',
    rows: [
      ['Rôle', 'L’AHT20 mesure température et humidité, le BMP280 la pression. Ils partagent le même bus I²C (adresses 0x38 et 0x77).'],
      ['Câble', '4 fils Dupont F-F détachés de la nappe arc-en-ciel, vers la barrette 1×4 de la carte.'],
      ['Ordre', 'SCL · GND · SDA · VDD (gardé identique des deux côtés)'],
    ],
    tip: 'Rapproche-le du TP4056 pendant une charge, ou de la tasse : la mesure s’en ressent. D’où son compartiment isolé dans le futur boîtier.',
  },
  tp: {
    title: 'Chargeur TP4056 USB-C',
    sub: 'Avec protection DW01 + 8205A',
    rows: [
      ['Rôle', 'Recharge l’accu à ~580 mA jusqu’à 4,2 V (résistance R_PROG de 2 kΩ, à vérifier). La protection coupe vers 2,5 V.'],
      ['Sorties', 'B+ / B- vers l’accu, OUT+ / OUT- vers le montage. OUT = tension de l’accu, rien n’est élevé.'],
      ['LED', 'Rouge = charge en cours · Bleue = chargé.'],
    ],
    tip: 'Il chauffe pendant la charge (~+20 °C) : garde-le loin du capteur.',
  },
  battery: {
    title: 'Accu 18650 LiitoKala 34B',
    sub: '3400 mAh, 3,7 V nominal (4,2 V plein)',
    rows: [
      ['Rôle', 'La réserve d’énergie. Rechargée sur place par l’USB-C du TP4056.'],
      ['Montage', 'Dans un support noir standard dont les fils rouge et noir sont soudés au TP4056.'],
      ['Sécurité', 'Ne jamais souder directement sur l’accu.'],
    ],
    tip: 'La consommation moyenne et l’autonomie estimée sont dans le panneau de gauche. Essaie « Rafraîchir seulement si ça change ».',
  },
  switch: {
    title: 'Interrupteur à bascule KCD11',
    sub: 'Clipsé dans une découpe de 10 × 15 mm',
    rows: [
      ['Rôle', 'Coupe le fil entre OUT+ du TP4056 et la carte. La charge par USB-C continue même éteint.'],
      ['Câble', 'Deux fils soudés sur ses cosses.'],
    ],
    tip: 'Clique dessus pour l’actionner.',
    action: 'toggle',
  },
  button: {
    title: 'Bouton poussoir PBS-110',
    sub: 'Montage en façade, perçage de 7 mm',
    rows: [
      ['Rôle', 'Réveille la station sur demande. Branché sur GPIO5 : seules les broches GPIO0 à 5 peuvent réveiller le C3 en sommeil profond.'],
      ['Câble', 'Deux fils soudés, vers les pastilles BTN et GND de la carte.'],
    ],
    tip: 'Clique dessus pour l’appuyer.',
    action: 'press',
  },
  mug: {
    title: 'Tasse',
    sub: 'Une source de chaleur… ou de froid',
    rows: [
      ['Rôle', 'Approche-la du capteur et règle sa température dans le panneau de gauche.'],
      ['À observer', 'Le capteur suit avec du retard (inertie thermique). La vapeur fait monter l’humidité, le froid aussi (air proche de la saturation).'],
    ],
    tip: 'Avec de l’eau glacée collée au capteur, guette l’alerte de condensation dans le journal.',
  },
};

export const WIRE_KIND = {
  ribbon: 'Nappe de l’écran : JST verrouillable côté écran, Dupont femelle côté carte.',
  dupont: 'Fil Dupont femelle-femelle : se branche sur une broche mâle 2,54 mm, sans soudure.',
  solder: 'Fil souple soudé aux deux bouts : solide, il ne se débranche pas tout seul.',
  usb: 'Câble USB-C : alimente le TP4056, qui recharge l’accu.',
  ribbonAngle: 'Nappe de l’écran : JST côté écran, Dupont femelle côté carte sur une barrette coudée à 90° (les fiches restent à plat).',
  ribbonSolder: 'Nappe de l’écran : JST côté écran, fils soudés directement dans la carte (le plus bas, mais plus démontable).',
  dupontAngle: 'Fil Dupont femelle-femelle, branché sur une barrette coudée à 90° : les fiches restent à plat au bord de la carte.',
};
