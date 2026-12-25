
"use client";

import {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
} from "react";

import {
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Menu,
  Undo2,
  Shuffle,
  BatteryFull,
  Image as ImageIcon,
  FolderOpen,
  Folder,
  ArrowDownWideNarrow,
} from "lucide-react";

// ========================================
// TYPES
// ========================================

type Photo = {
  id: string;
  trip: string;
  location: string;
  date: string;
  image: string;
};

const INTERVAL = 10000;

// ========================================
// TRIP EMOJIS
// ========================================

const TRIP_EMOJIS: Record<string, string> = {
  "Amsterdam 2025": "🇳🇱",
  "Chicago": "🏙️",
  "Colorado": "🏔️",
  "Edinburgh 2025": "🏰",
  "England 2025": "🏴󠁧󠁢󠁥󠁮󠁧󠁿",
  "Florida 2025": "🌴",
  "India 2026": "🇮🇳",
  "Japan 2026": "🇯🇵",
  "Lucas' Wedding": "💍",
  "Madeira 2025": "🇵🇹",
  "Madison Marathon 2025": "🏃",
  "Maryland 2026": "🦀",
  "Maryland Thanksgiving 2025": "🦃",
  "Mexico City 2024": "🇲🇽",
  "New York City 2026": "🗽",
  "Oahu 2026": "🌺",
  "Oaxaca 2026": "🇲🇽",
  "Paris 2025": "🇫🇷",
  "Peru 2026": "🇵🇪",
  "Pacific Northwest 2026": "🌲",
  "San Diego 2026": "🏄",
  "San Francisco 2025": "🌉",
  "Toronto 2025": "🇨🇦",
  "Turkey 2026": "🇹🇷",
};

// ========================================
// SHUFFLE QUEUE
// ========================================

function createShuffleQueue(
  totalPhotos: number,
  currentIndex: number
): number[] {
  const indices = Array.from(
    { length: totalPhotos },
    (_, index) => index
  ).filter((index) => index !== currentIndex);

  // Fisher-Yates shuffle
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));

    [indices[i], indices[j]] = [
      indices[j],
      indices[i],
    ];
  }

  return indices;
}

// ========================================
// DATE FORMATTING
// ========================================

function getDateTimestamp(date: string): number {
  if (!date) return 0;

  const timestamp = new Date(
    `${date}T12:00:00`
  ).getTime();

  return Number.isFinite(timestamp)
    ? timestamp
    : 0;
}

function formatDate(date: string) {
  if (!date) return "Unknown date";

  const parsedDate = new Date(`${date}T12:00:00`);

  if (Number.isNaN(parsedDate.getTime())) {
    return "Unknown date";
  }

  return parsedDate.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatTripDate(timestamp: number) {
  if (!timestamp) return "";

  return new Date(timestamp).toLocaleDateString(
    "en-US",
    {
      month: "short",
      year: "numeric",
    }
  );
}

// ========================================
// MAIN COMPONENT
// ========================================

export default function Home() {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [shuffle, setShuffle] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [selectedTrip, setSelectedTrip] = useState(0);
  const [timerKey, setTimerKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const shuffleQueue = useRef<number[]>([]);

  const selectedTripRef = useRef<HTMLButtonElement | null>(
    null
  );

  // ========================================
  // LOAD PHOTOGRAPH METADATA
  // ========================================

  useEffect(() => {
    const controller = new AbortController();

    fetch("/photos.json", {
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) {
          throw new Error("Could not load photographs.");
        }

        return response.json();
      })
      .then((data: Photo[]) => {
        if (!Array.isArray(data)) {
          throw new Error("Invalid photograph metadata.");
        }

        // Sort photographs chronologically.
        // Missing dates appear at the end.
        const sortedPhotos = [...data].sort((a, b) => {
          const dateA =
            getDateTimestamp(a.date) || Infinity;

          const dateB =
            getDateTimestamp(b.date) || Infinity;

          if (dateA !== dateB) {
            return dateA < dateB ? -1 : 1;
          }

          return a.image.localeCompare(b.image);
        });

        setPhotos(sortedPhotos);

        // Start with the first photograph from
        // the most recent trip.
        let newestPhotoIndex = -1;
        let newestTimestamp = 0;

        sortedPhotos.forEach((photo, index) => {
          const timestamp = getDateTimestamp(
            photo.date
          );

          if (timestamp > newestTimestamp) {
            newestTimestamp = timestamp;
            newestPhotoIndex = index;
          }
        });

        if (newestPhotoIndex !== -1) {
          const newestTrip =
            sortedPhotos[newestPhotoIndex].trip;

          const firstPhotoIndex =
            sortedPhotos.findIndex(
              (photo) => photo.trip === newestTrip
            );

          setCurrentIndex(
            Math.max(firstPhotoIndex, 0)
          );
        }
      })
      .catch((err) => {
        if (err.name !== "AbortError") {
          setError(err.message);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, []);

  const currentPhoto = photos[currentIndex];

  // ========================================
  // GROUP PHOTOGRAPHS BY TRIP
  // ========================================

  const photosByTrip = useMemo(() => {
    const grouped = new Map<string, number[]>();

    photos.forEach((photo, index) => {
      if (!grouped.has(photo.trip)) {
        grouped.set(photo.trip, []);
      }

      grouped.get(photo.trip)!.push(index);
    });

    return grouped;
  }, [photos]);

  // ========================================
  // GENERATE AND SORT TRIP DETAILS
  // NEWEST TO OLDEST
  // ========================================

  const tripDetails = useMemo(() => {
    const details = Array.from(
      photosByTrip.entries()
    ).map(([trip, indices]) => {
      let latestDate = 0;

      // Find the most recent photograph in this trip
      indices.forEach((index) => {
        const timestamp = getDateTimestamp(
          photos[index].date
        );

        latestDate = Math.max(
          latestDate,
          timestamp
        );
      });

      return {
        name: trip,
        emoji: TRIP_EMOJIS[trip] || "📷",
        count: indices.length,
        cover: photos[indices[0]]?.image,
        latestDate,
      };
    });

    // Newest trips first.
    // Alphabetical order for matching dates.
    return details.sort((a, b) => {
      return (
        b.latestDate - a.latestDate ||
        a.name.localeCompare(b.name)
      );
    });
  }, [photos, photosByTrip]);

  // Trip names in the same order as the menu
  const trips = useMemo(() => {
    return tripDetails.map((trip) => trip.name);
  }, [tripDetails]);

  // ========================================
  // CURRENT TRIP PHOTOGRAPHS
  // ========================================

  const tripIndices = useMemo(() => {
    if (!currentPhoto) return [];

    return photosByTrip.get(currentPhoto.trip) || [];
  }, [photosByTrip, currentPhoto]);

  // ========================================
  // SLIDESHOW TIMER
  // ========================================

  const resetTimer = useCallback(() => {
    setTimerKey((key) => key + 1);
  }, []);

  // ========================================
  // CHRONOLOGICAL PHOTO NAVIGATION
  // ========================================

  const navigatePhoto = useCallback(
    (direction: number) => {
      if (!tripIndices.length) return;

      const position = tripIndices.indexOf(
        currentIndex
      );

      const nextPosition =
        (position + direction + tripIndices.length) %
        tripIndices.length;

      const nextIndex = tripIndices[nextPosition];

      setCurrentIndex(nextIndex);
      resetTimer();
    },
    [currentIndex, tripIndices, resetTimer]
  );

  // ========================================
  // RANDOM PHOTO NAVIGATION
  // ========================================

  const randomPhoto = useCallback(() => {
    if (photos.length <= 1) {
      resetTimer();
      return;
    }

    // Generate another randomized sequence
    // when the current queue is exhausted
    if (shuffleQueue.current.length === 0) {
      shuffleQueue.current = createShuffleQueue(
        photos.length,
        currentIndex
      );
    }

    const nextIndex = shuffleQueue.current.shift();

    if (nextIndex !== undefined) {
      setCurrentIndex(nextIndex);
    }

    resetTimer();
  }, [photos.length, currentIndex, resetTimer]);

  // ========================================
  // LEFT AND RIGHT BUTTON NAVIGATION
  // ========================================

  const handlePhotoNavigation = useCallback(
    (direction: number) => {
      if (menuOpen) return;

      if (shuffle) {
        // Both directions display a random photo
        randomPhoto();
      } else {
        // Navigate within the current trip
        navigatePhoto(direction);
      }
    },
    [
      menuOpen,
      shuffle,
      randomPhoto,
      navigatePhoto,
    ]
  );

  // ========================================
  // SHUFFLE TOGGLE
  // ========================================

  const toggleShuffle = useCallback(() => {
    if (photos.length === 0) return;

    if (!shuffle) {
      // Turn shuffle ON
      shuffleQueue.current = createShuffleQueue(
        photos.length,
        currentIndex
      );

      setShuffle(true);

      // Immediately display a random photograph
      randomPhoto();
    } else {
      // Turn shuffle OFF
      setShuffle(false);
      shuffleQueue.current = [];

      // Keep the current photograph and
      // continue playing its associated trip.
    }

    setMenuOpen(false);
    resetTimer();
  }, [
    shuffle,
    photos.length,
    currentIndex,
    randomPhoto,
    resetTimer,
  ]);

  // ========================================
  // AUTOMATIC 10-SECOND SLIDESHOW
  // ========================================

  useEffect(() => {
    if (menuOpen || photos.length === 0) return;

    const timer = window.setTimeout(() => {
      if (shuffle) {
        randomPhoto();
      } else {
        navigatePhoto(1);
      }
    }, INTERVAL);

    return () => window.clearTimeout(timer);
  }, [
    currentIndex,
    shuffle,
    menuOpen,
    photos.length,
    timerKey,
    randomPhoto,
    navigatePhoto,
  ]);

  // ========================================
  // IMAGE PREFETCHING
  // ========================================

  useEffect(() => {
    if (!currentPhoto || menuOpen) return;

    let nextIndex: number | undefined;

    if (shuffle) {
      if (shuffleQueue.current.length === 0) {
        shuffleQueue.current = createShuffleQueue(
          photos.length,
          currentIndex
        );
      }

      nextIndex = shuffleQueue.current[0];
    } else {
      if (!tripIndices.length) return;

      const position = tripIndices.indexOf(
        currentIndex
      );

      nextIndex =
        tripIndices[
          (position + 1) % tripIndices.length
        ];
    }

    if (nextIndex === undefined) return;

    const nextPhoto = photos[nextIndex];

    if (!nextPhoto) return;

    const image = new window.Image();
    image.src = nextPhoto.image;
  }, [
    currentPhoto,
    currentIndex,
    shuffle,
    tripIndices,
    photos,
    menuOpen,
  ]);

  // ========================================
  // TRIP MENU CONTROLS
  // ========================================

  const openMenu = useCallback(() => {
    if (!trips.length) return;

    const index = trips.indexOf(
      currentPhoto?.trip ?? ""
    );

    setSelectedTrip(Math.max(index, 0));
    setMenuOpen(true);
  }, [trips, currentPhoto]);

  const closeMenu = useCallback(() => {
    setMenuOpen(false);
    resetTimer();
  }, [resetTimer]);

  const navigateMenu = useCallback(
    (direction: number) => {
      if (!trips.length) return;

      setSelectedTrip(
        (previous) =>
          (previous + direction + trips.length) %
          trips.length
      );
    },
    [trips.length]
  );

  // Keep the selected trip visible
  useEffect(() => {
    if (menuOpen) {
      selectedTripRef.current?.scrollIntoView({
        block: "nearest",
        behavior: "instant",
      });
    }
  }, [selectedTrip, menuOpen]);

  // Select a trip and disable shuffle
  const selectTrip = useCallback(
    (index: number = selectedTrip) => {
      const trip = trips[index];

      if (!trip) return;

      const indices = photosByTrip.get(trip);

      if (!indices?.length) return;

      setCurrentIndex(indices[0]);
      setShuffle(false);

      shuffleQueue.current = [];

      setMenuOpen(false);
      resetTimer();
    },
    [
      selectedTrip,
      trips,
      photosByTrip,
      resetTimer,
    ]
  );

  // Center SET button
  const handleSelect = useCallback(() => {
    if (menuOpen) {
      selectTrip();
    } else {
      openMenu();
    }
  }, [menuOpen, selectTrip, openMenu]);

  // ========================================
  // KEYBOARD CONTROLS
  // ========================================

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLButtonElement &&
        (event.key === "Enter" || event.key === " ")
      ) {
        return;
      }

      switch (event.key) {
        case "ArrowUp":
          event.preventDefault();

          if (menuOpen) {
            navigateMenu(-1);
          }

          break;

        case "ArrowDown":
          event.preventDefault();

          if (menuOpen) {
            navigateMenu(1);
          }

          break;

        case "ArrowLeft":
          event.preventDefault();
          handlePhotoNavigation(-1);
          break;

        case "ArrowRight":
          event.preventDefault();
          handlePhotoNavigation(1);
          break;

        case "Enter":
          event.preventDefault();
          handleSelect();
          break;

        case "Escape":
          if (menuOpen) {
            closeMenu();
          }
          break;

        case "m":
        case "M":
          if (menuOpen) {
            closeMenu();
          } else {
            openMenu();
          }
          break;

        case "s":
        case "S":
          if (!event.repeat) {
            toggleShuffle();
          }
          break;
      }
    };

    window.addEventListener(
      "keydown",
      handleKeyDown
    );

    return () => {
      window.removeEventListener(
        "keydown",
        handleKeyDown
      );
    };
  }, [
    menuOpen,
    navigateMenu,
    handlePhotoNavigation,
    handleSelect,
    closeMenu,
    openMenu,
    toggleShuffle,
  ]);

  // ========================================
  // CAMERA INTERFACE
  // ========================================

  return (
    <main className="viewfinder-page">
      <div className="camera">

        {/* Camera branding */}
        <header className="camera-header">
          <div className="camera-brand">
            KODAK <span>PIXPRO</span>
          </div>

          <span className="camera-model">
            FZ55
          </span>
        </header>

        <div className="camera-body">

          {/* LCD display */}
          <section className="screen-bezel">
            <div className="lcd-screen">

              {loading ? (
                <div className="screen-message">
                  Loading memories...
                </div>
              ) : error ? (
                <div className="screen-message">
                  {error}
                </div>
              ) : !currentPhoto ? (
                <div className="screen-message">
                  No photographs found.
                </div>
              ) : menuOpen ? (

                /* ========================================
                   TRIP SELECTION MENU
                ======================================== */

                <div className="trip-menu">

                  {/* Menu header */}
                  <div className="menu-header">
                    <div className="menu-heading">
                      <FolderOpen size={19} />
                      <span>MEMORIES</span>
                    </div>

                    <span className="menu-total">
                      {trips.length} TRIPS
                    </span>
                  </div>

                  {/* Menu subheader */}
                  <div className="menu-subheader">

                    <span
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "5px",
                      }}
                    >
                      <ArrowDownWideNarrow size={12} />
                      NEWEST FIRST
                    </span>

                    <span>
                      {String(selectedTrip + 1).padStart(
                        2,
                        "0"
                      )}

                      {" / "}

                      {String(trips.length).padStart(
                        2,
                        "0"
                      )}
                    </span>
                  </div>

                  {/* Scrollable trip list */}
                  <div className="trip-list">

                    {tripDetails.map((trip, index) => (
                      <button
                        key={trip.name}
                        ref={
                          selectedTrip === index
                            ? selectedTripRef
                            : undefined
                        }
                        className={`trip-option ${
                          selectedTrip === index
                            ? "trip-selected"
                            : ""
                        }`}
                        onClick={() => selectTrip(index)}
                      >

                        {/* Trip number */}
                        <span className="trip-number">
                          {String(index + 1).padStart(
                            2,
                            "0"
                          )}
                        </span>

                        {/* Trip thumbnail */}
                        <div className="trip-thumbnail">
                          {trip.cover ? (
                            <img
                              src={trip.cover}
                              alt=""
                              loading="lazy"
                            />
                          ) : (
                            <Folder size={20} />
                          )}
                        </div>

                        {/* Trip information */}
                        <div className="trip-information">

                          <span className="trip-title">

                            <span className="trip-emoji">
                              {trip.emoji}
                            </span>

                            <span className="trip-name">
                              {trip.name}
                            </span>

                          </span>

                          <span className="trip-photo-count">
                            {trip.count}{" "}

                            {trip.count === 1
                              ? "photo"
                              : "photos"}

                            {trip.latestDate > 0 && (
                              <>
                                {" · "}
                                {formatTripDate(
                                  trip.latestDate
                                )}
                              </>
                            )}
                          </span>

                        </div>

                        <ChevronRight
                          size={17}
                          className="trip-arrow"
                        />

                      </button>
                    ))}

                  </div>

                  {/* Menu navigation hints */}
                  <div className="menu-footer">

                    <div className="menu-footer-item">
                      <ChevronUp size={13} />
                      <ChevronDown size={13} />
                      <span>Browse</span>
                    </div>

                    <div className="menu-footer-item">
                      <span className="menu-key">
                        SET
                      </span>
                      <span>Select</span>
                    </div>

                    <div className="menu-footer-item">
                      <Undo2 size={13} />
                      <span>Back</span>
                    </div>

                  </div>

                </div>

              ) : (

                /* ========================================
                   PHOTOGRAPH PLAYBACK
                ======================================== */

                <div className="photo-screen">

                  {/* Current photograph */}
                  <img
                    src={currentPhoto.image}
                    alt={currentPhoto.location}
                    className="display-photo"
                    draggable={false}
                  />

                  {/* Top screen indicators */}
                  <div className="screen-top">

                    <span className="screen-label">
                      {shuffle ? (
                        <Shuffle size={13} />
                      ) : (
                        <ImageIcon size={13} />
                      )}

                      {shuffle
                        ? "SHUFFLE"
                        : "PLAYBACK"}
                    </span>

                    <BatteryFull size={21} />

                  </div>

                  {/* Photograph metadata */}
                  <div className="screen-bottom">

                    <div className="photo-metadata">

                      {/* Trip name and emoji */}
                      <span className="photo-trip">

                        <span>
                          {TRIP_EMOJIS[
                            currentPhoto.trip
                          ] || "📷"}
                        </span>

                        {currentPhoto.trip}

                      </span>

                      {/* Location */}
                      <h2>
                        {currentPhoto.location}
                      </h2>

                      {/* Capture date */}
                      <span className="photo-date">
                        {formatDate(currentPhoto.date)}
                      </span>

                    </div>

                    {/* Photograph counter */}
                    <span className="photo-count">
                      {shuffle
                        ? currentIndex + 1
                        : tripIndices.indexOf(
                            currentIndex
                          ) + 1}

                      /

                      {shuffle
                        ? photos.length
                        : tripIndices.length}
                    </span>

                  </div>

                  {/* Slideshow progress */}
                  <div className="progress-track">
                    <div
                      key={timerKey}
                      className="progress-fill"
                      style={{
                        animationDuration: `${INTERVAL}ms`,
                      }}
                    />
                  </div>

                </div>
              )}

            </div>
          </section>

          {/* ========================================
              CAMERA CONTROLS
          ======================================== */}

          <aside className="camera-controls">

            {/* Menu and back buttons */}
            <div className="top-buttons">

              <div className="control-group">
                <button
                  className="camera-button"
                  aria-label="Trip menu"
                  onClick={
                    menuOpen ? closeMenu : openMenu
                  }
                >
                  <Menu size={19} />
                </button>

                <span>MENU</span>
              </div>

              <div className="control-group">
                <button
                  className="camera-button"
                  aria-label="Back"
                  onClick={() => {
                    if (menuOpen) closeMenu();
                  }}
                >
                  <Undo2 size={19} />
                </button>

                <span>BACK</span>
              </div>

            </div>

            {/* Directional pad */}
            <div className="direction-pad">

              {/* UP */}
              <button
                className="direction up"
                aria-label="Up"
                onClick={() => {
                  if (menuOpen) navigateMenu(-1);
                }}
              >
                <ChevronUp />
              </button>

              {/* LEFT */}
              <button
                className="direction left"
                aria-label={
                  shuffle
                    ? "Random photograph"
                    : "Previous photograph"
                }
                onClick={() =>
                  handlePhotoNavigation(-1)
                }
              >
                <ChevronLeft />
              </button>

              {/* CENTER SELECT */}
              <button
                className="select-button"
                aria-label="Select"
                onClick={handleSelect}
              >
                SET
              </button>

              {/* RIGHT */}
              <button
                className="direction right"
                aria-label={
                  shuffle
                    ? "Random photograph"
                    : "Next photograph"
                }
                onClick={() =>
                  handlePhotoNavigation(1)
                }
              >
                <ChevronRight />
              </button>

              {/* DOWN */}
              <button
                className="direction down"
                aria-label="Down"
                onClick={() => {
                  if (menuOpen) navigateMenu(1);
                }}
              >
                <ChevronDown />
              </button>

            </div>

            {/* Shuffle button and indicator */}
            <div className="shuffle-control">

              <button
                className={`shuffle-button ${
                  shuffle ? "shuffle-active" : ""
                }`}
                aria-label="Toggle shuffle"
                aria-pressed={shuffle}
                onClick={toggleShuffle}
              >
                <Shuffle size={18} />
                SHUFFLE
              </button>

              <div
                className={`indicator ${
                  shuffle ? "indicator-active" : ""
                }`}
              >
                <span
                  className={`indicator-light ${
                    shuffle ? "light-on" : ""
                  }`}
                />

                <span>
                  {shuffle ? "ON" : "OFF"}
                </span>
              </div>

            </div>

          </aside>
        </div>

        {/* Camera footer */}
        <footer className="camera-footer">
          <span>DIGITAL CAMERA</span>
          <span>VIEWFINDER.</span>
        </footer>

      </div>

      {/* Keyboard shortcuts */}
      <p className="keyboard-hint">
        Arrow keys to navigate · Enter to select · M for menu
        · S for shuffle · Esc to go back
      </p>

    </main>
  );
}
