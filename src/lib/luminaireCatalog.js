export const DRIVER_CATALOG = {
  Tridonic: [
    "LC 55W 350–1050mA flexC NF h16 EXC4",
    "LC 60W 350–1050mA flexC NF h16 EXC4",
    "LC 100W 350–1050mA flexC NF h16 EXC4",
    "LC 120W 350–1050mA flexC NF h16 EXC4",
    "LC 150W 350–1050mA flexC NF h16 EXC4",
  ],
  "Mean Well": [
    "HLG-60H-24A",
    "HLG-100H-24A",
    "HLG-120H-24A",
    "HLG-150H-24A",
  ],
  Inventronics: [
    "EBC-060S070ST",
    "EBC-100S105ST",
    "EBC-150S140ST",
  ],
  LIFUD: [
    "LF-GS-X60W",
    "LF-GS-X100W",
    "LF-GS-X150W",
    "LF-GPD-X60W",
    "LF-GPD-X100W",
    "LF-GPD-X150W",
  ],
  Eaglerise: [
    "ELG-60W-24A",
    "ELG-100W-24A",
    "ELG-150W-24A",
    "ELG-200W-24A",
  ],
  ECOLIFE: [
    "ECOLIFE 24V 60W",
    "ECOLIFE 24V 100W",
    "ECOLIFE 24V 150W",
    "ECOLIFE 24V 200W",
  ],
};

export const EMERGENCY_CATALOG = {
  KVD: ["KVD188C", "KVD186C", "KVD-S3"],
  "Boke": ["BK-EM-3W", "BK-EM-5W", "BK-EM-10W"],
  "Sunlux": ["SL-EM-3W", "SL-EM-5W"],
  "NVC": ["NVC-EM-3W", "NVC-EM-5W"],
  "Hengtong": ["HT-EM-3W", "HT-EM-5W"],
};

export const SMART_SYSTEMS = [
  { value: "none", label: "Нет", article: "" },
  { value: "DALI", label: "DALI", article: "D" },
  { value: "TUYA", label: "TUYA", article: "T" },
  { value: "ZIGBEE", label: "ZIGBEE", article: "Z" },
  { value: "CASAMBI", label: "CASAMBI", article: "C" },
  { value: "BLE", label: "BLE", article: "B" },
  { value: "WIFI", label: "WIFI", article: "W" },
];

export const LED_CATALOG = {
  Osram: [
    "DURIS E 2835 0.2W (GW JTLMS1.EM)",
    "DURIS E 2835 0.5W (GW JTLRS1.EM)",
  ],
  Samsung: ["LM281B+", "LM301B"],
  "Seoul Semiconductor": ["2835 0.2W", "2835 0.5W"],
  SANAN: ["2835 0.2W", "2835 0.5W", "3030 0.5W"],
  BRIDGELUX: ["2835 0.2W", "2835 0.5W", "5050 1W"],
  MLS: ["2835 0.2W", "2835 0.5W"],
  GREE: ["2835 0.2W", "2835 0.5W", "3030 0.5W"],
};