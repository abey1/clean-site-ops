export const INSPECTION_TEMPLATES = {
  office: [
    "Reception floor clean and free of debris",
    "Office desks wiped",
    "Waste bins emptied",
    "Kitchen benches sanitised",
    "Washrooms cleaned and disinfected",
    "Mirrors free from streaks",
    "Glass doors free from fingerprints",
    "High-touch surfaces sanitised",
    "Carpet vacuumed",
    "Cleaning equipment stored correctly",
  ],
  medical: [
    "Reception surfaces cleaned",
    "Waiting area floors cleaned",
    "Washrooms sanitised",
    "High-touch surfaces disinfected",
    "Waste bins emptied",
    "Staff kitchen cleaned",
    "Glass partitions cleaned",
    "Consumables replenished",
  ],
  warehouse: [
    "Walkways clear of debris",
    "Loading-area floor cleaned",
    "Staff amenities cleaned",
    "Lunchroom benches wiped",
    "Rubbish collection points emptied",
    "Dust accumulation removed",
    "Cleaning equipment returned to storage",
    "Washrooms cleaned",
  ],
  retail: [
    "Entrance glass cleaned",
    "Customer walkways cleaned",
    "Floor free from spills",
    "Common-area bins emptied",
    "Washrooms cleaned",
    "Mirrors polished",
    "Staff facilities cleaned",
    "Consumables replenished",
  ],
} as const;

export const INSPECTION_NOTES = [
  "Dust visible on the reception counter.",
  "Waste bin in the staff kitchen has not been emptied.",
  "Water marks remain on the bathroom mirror.",
  "Fingerprints visible on the entrance glass.",
  "Carpet requires additional vacuuming.",
  "Soap dispenser requires replenishment.",
  "Floor corners require further attention.",
];

export const INSPECTION_RESPONSES = [
  "The reception counter has been wiped and sanitised.",
  "The rubbish bin has been emptied and a new liner installed.",
  "The bathroom mirror has been cleaned again.",
  "The carpet has been vacuumed, including the edges.",
  "The soap dispenser has been refilled.",
];
