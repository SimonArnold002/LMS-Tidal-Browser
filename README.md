# TIDAL Browser — for Lyrion Music Server

A more modern Material interface for the TIDAL streaming service plugin.

**The TIDAL plugin is needed for it to work.** TIDAL Browser is a UI interface to it only: the TIDAL plugin does the signing in and the playing.

## Features

| Feature | What it does |
|---|---|
| **Home** | For You and Staff Picks, with your mixes and suggested new albums first |
| **Explore** | Genres, moods, and TIDAL's New, Recommended, Top 20 and Exclusive |
| **Collection** | Your saved mixes, playlists, albums, songs and artists |
| **Album pages** | Cover, format, facts and tracks, with the review where TIDAL has one |
| **Artist pages** | Photo, biography, top tracks, releases and similar artists |
| **Search** | TIDAL's top hit, then playlists, artists, albums and songs |
| **Lists your way** | Sort, search within, grid or list, with each section's sort remembered |
| **Play** | Play, shuffle, append or play next, from Material's own menus |
| **TIDAL favourites** | Add or remove an album, artist, playlist or song from its menu |
| **Home shelves** | New albums for you, My Mix and Moods for Material's Home screen |
| **Any screen** | Desktop, tablet and phone, in your Material theme |

## The pages

### Home

Your mixes, new albums picked for you and the rest of TIDAL's own rows. **For You** and **Staff Picks** are in the dropdown at the left.

<img src="docs/images/desktop-home.jpg" width="832" alt="Home on a desktop, with rows of mixes and suggested new albums">

<img src="docs/images/desktop-home-menu.jpg" width="408" alt="The dropdown of Home, with For You and Staff Picks"> <img src="docs/images/desktop-staff-picks.jpg" width="408" alt="Staff Picks: The Hits and New Tracks">

### Explore

Genres, moods, and TIDAL's New, Recommended, Top 20 and Exclusive. A genre opens its own page of playlists, albums and songs.

<img src="docs/images/desktop-explore.jpg" width="408" alt="Explore, with rows of genres and moods"> <img src="docs/images/desktop-genre.jpg" width="408" alt="The Pop page: playlists, albums and songs">

### Collection

The mixes, playlists, albums, songs and artists you have saved in TIDAL.

<img src="docs/images/desktop-collection.jpg" width="832" alt="Collection, with a saved mix and a saved album">

### Lists

**More** opens the whole list. Its tools are in the ⋮ menu: search within, sort, and grid or list. The sort you pick is remembered for each section.

<img src="docs/images/desktop-list-tools.jpg" width="408" alt="The menu of a list: Search within, Sort and Toggle view"> <img src="docs/images/desktop-list-sort.jpg" width="408" alt="The sort choices: TIDAL order, alphabetically, or by artist and album">

<img src="docs/images/desktop-list-within.jpg" width="408" alt="New Albums narrowed by a search within the list"> <img src="docs/images/desktop-list-rows.jpg" width="408" alt="New Albums as a list of rows">

### Albums

Play, append or play next from under the cover. The details show the format, Lossless or Hi-Res Lossless, with buttons for the artist and TIDAL's page below. The info button opens the review, and the ⋮ menu holds the rest, TIDAL favourites included.

<img src="docs/images/desktop-album.jpg" width="408" alt="An album page: cover, play buttons, facts and tracks"> <img src="docs/images/desktop-review.jpg" width="408" alt="The album review">

<img src="docs/images/desktop-album-menu.jpg" width="408" alt="The album menu, with Add to TIDAL favorites near the end">

### Artists

The latest release, top tracks, albums, singles and EPs, with the biography and similar artists behind the info button. The ⋮ menu has search within and TIDAL favourites.

<img src="docs/images/desktop-artist.jpg" width="408" alt="An artist page"> <img src="docs/images/desktop-biography.jpg" width="408" alt="The artist biography, with similar artists below it">

### Search

The magnifier is on every page. TIDAL's top hit comes first, then playlists, artists, albums and songs.

<img src="docs/images/desktop-search.jpg" width="832" alt="Search results: the top hit, playlists and artists">

### On a phone

The same pages and menus, in one column.

<img src="docs/images/phone-home.jpg" width="196" alt="Home on a phone"> <img src="docs/images/phone-explore.jpg" width="196" alt="Explore on a phone"> <img src="docs/images/phone-genre.jpg" width="196" alt="A genre on a phone"> <img src="docs/images/phone-list-tools.jpg" width="196" alt="The menu of a list on a phone">

<img src="docs/images/phone-album.jpg" width="196" alt="An album on a phone"> <img src="docs/images/phone-artist.jpg" width="196" alt="An artist on a phone"> <img src="docs/images/phone-biography.jpg" width="196" alt="The artist biography on a phone"> <img src="docs/images/phone-search.jpg" width="196" alt="Search results on a phone">

## Requirements

- **Lyrion Music Server**
- **TIDAL plugin**, installed and signed in (tested with 1.11.1)
- **Material Skin 6.5.1** or later

## Installation

In LMS go to **Settings → Plugins → Additional Repositories** and add:

```
https://simonarnold002.github.io/LMS-Tidal-Browser/repo.xml
```

Then install **TIDAL Browser** from the plugin list and restart LMS.

### Refresh Material

**TIDAL Browser doesn't show until Material has been refreshed.** Once LMS has restarted, do this in every browser you use Material in:

| System | How to refresh |
|---|---|
| **Windows** | Chrome, Edge, Firefox: **Ctrl + F5** or **Ctrl + Shift + R** |
| **macOS** | Safari: **Option + Command + R**. Chrome, Edge, Firefox: **Command + Shift + R** |
| **Linux, ChromeOS** | Chrome, Firefox: **Ctrl + Shift + R** |
| **iPhone, iPad** | Safari: the reload arrow in the address bar. Chrome: **⋯ → Reload** (iPad: the reload button) |
| **Android** | Chrome, Firefox: **⋮**, then the reload arrow |

If Material is on your Home Screen as an app, close it fully and open it again.

Refresh the same way after an update.

Open the plugin from **Apps → TIDAL Browser**.

## Credits

- [HuibSmeets](https://github.com/HuibSmeets): the look of the buttons under an album's cover, adapted from their fork of Qobuz Browser.

## License

MIT, see [LICENSE](LICENSE).
