# Podcast feed tags that can improve Schema.org recommendations

The debugger now suggests the show’s identifier and genres. For a uniquely matched episode it can also suggest its number, season, duration, artwork, media enclosure, transcripts, and chapter clips. The tables below describe additional mappings worth considering. [Apple’s RSS guide][apple] · [Podcast Namespace inventory][namespace] · [Schema.org PodcastEpisode][episode-schema]

## What Alex’s feed can supply today

| Entity | Feed evidence | Suggested JSON-LD |
| --- | --- | --- |
| *Podcasting Made Simple* | Podcast GUID `9a1acca3-3dca-5dbc-9bcd-a01ba68dd799` | Add an `identifier` with `@type: PropertyValue`, `propertyID: "podcast:guid"`, and the UUID as its `value`. Keep the page’s existing `@id`. |
| Same series | Education → How To, Business → Marketing, Business → Entrepreneurship | Suggest the five distinct genre labels. Preserve the three category paths for anyone who needs Apple’s hierarchy. |
| *How Podcast Guests Can Turn Interviews Into Leads* | Episode 413, duration 726 seconds, MP3 enclosure | On the matched episode, suggest `episodeNumber: 413`, `duration: "PT12M6S"`, and an `AudioObject` with the enclosure’s actual URL and `encodingFormat: "audio/mpeg"`. |
| Same episode | One transcript in HTML, JSON, SRT, and VTT | Link one transcript work, with its four representations. The feed supplies URLs and MIME types. None of these four entries declares `rel="captions"`. |
| Same episode | The chapter file starts “Why Podcast Guest CTAs Fail” at 0 seconds and “Turn Interview Attention Into Action” at 87 seconds | Suggest named `Clip` nodes with `startOffset: 0` and `startOffset: 87`. Those times come from the linked chapter file. |

The show and episode rows use different identities. The series page can receive the GUID and genres even when it has no episode entity. The episode fields belong on the entity matched to episode 413. [Public RSS feed](https://feeds.buzzsprout.com/367916.rss) · [Episode page](https://podmatch.com/ep/413) · [HTML transcript](https://www.buzzsprout.com/367916/19575486/transcript) · [Chapter file](https://www.buzzsprout.com/367916/19575486/chapters.json)

## iTunes namespace

The first table covers all 14 iTunes elements in Apple’s RSS guide as checked on December 12, 2026. “Show” means the RSS channel. “Episode” means the matched RSS item. [Apple’s RSS guide][apple]

| Tag | Scope | Recommendation |
| --- | --- | --- |
| `itunes:category` | Show | Map parent and child labels to `genre`. Deduplicate repeated parents. For consumers that need Apple’s taxonomy, use a `DefinedTerm` with the full path as its name and identify the term set. [genre](https://schema.org/genre) |
| `itunes:image` | Show or episode | Use the `href` as `image` on the work it illustrates. Show artwork already feeds the debugger. An item’s artwork can fill the episode’s image independently. [image](https://schema.org/image) |
| `itunes:duration` | Episode | Convert seconds or clock notation to an ISO 8601 `duration`. Take it from the matched item. [duration](https://schema.org/duration) |
| `itunes:episode` | Episode | Use the declared positive integer as `episodeNumber`. Feed position can change with pagination and release order. [episodeNumber](https://schema.org/episodeNumber) |
| `itunes:season` | Episode | Link `partOfSeason` to a `PodcastSeason` carrying `seasonNumber`. Reuse the season entity within that series. [partOfSeason](https://schema.org/partOfSeason) |
| `itunes:title` | Show or episode | Use as a fallback `name`. When a page already has a public title and the Apple title is meaningfully different, suggest `alternateName`. [alternateName](https://schema.org/alternateName) |
| `itunes:author` | Show, also found on items | Continue using the byline for `author`. A named network can be an `Organization`. A named individual can use the existing person-credit path. A role label or a group byline alone cannot establish an individual’s name. [author](https://schema.org/author) |
| `itunes:explicit` | Show or episode | An explicitly supplied flag supports `contentRating` text such as “Explicit” or “Clean” at that scope. Absence leaves the rating unknown. Overall suitability for children is a separate editorial judgment. [contentRating](https://schema.org/contentRating) |
| `itunes:complete` | Show | An explicit `Yes` supports `creativeWorkStatus: "Completed"`. The feed supplies no completion date. [creativeWorkStatus](https://schema.org/creativeWorkStatus) |
| `itunes:episodeType` | Episode | Keep `full` and `bonus` as feed classifications. `trailer` can establish the purpose of a promotional episode or media object. Use its episode/season context and the media-type rules below. [trailer](https://schema.org/trailer) |
| `itunes:type` | Show | `serial` and `episodic` control presentation order. Retain them as feed information. An explicitly published episode list can carry its own ordering. [Apple episode order](https://podcasters.apple.com/support/3143-how-to-set-the-order-of-podcast-episodes) |
| `itunes:new-feed-url` | Show | A migration hint. After confirming the destination serves the same show, the active feed URL can supply `webFeed`. Preserve the show’s public page URL. [webFeed](https://schema.org/webFeed) |
| `itunes:block` | Show or episode | A directory distribution instruction. It establishes neither public access terms nor a content rating. |
| `itunes:applepodcastsverify` | Show | An Apple account verification token. Exclude it from public JSON-LD recommendations. |

Older feeds contain further iTunes fields. These are useful for reading existing data. [iTunes compatibility reference](https://feedsmith.dev/reference/namespaces/itunes)

| Legacy tags | Recommendation |
| --- | --- |
| `itunes:summary`, `itunes:subtitle` | Use the summary as a fallback `description`. A subtitle that actually summarizes the work can supply `abstract`. Skip duplicated titles and promotional taglines. [abstract](https://schema.org/abstract) |
| `itunes:keywords` | Split the legacy comma-separated list, trim and deduplicate, then suggest `keywords` on the source work. [keywords](https://schema.org/keywords) |
| `itunes:isClosedCaptioned` | An affirmative item-level value supports a closed-caption accessibility feature on the video. A caption asset URL requires its own source. [Accessibility feature vocabulary](https://kb.daisy.org/publishing/docs/metadata/schema.org/accessibilityFeature.html) |
| `itunes:order` | Historical directory sort preference. Preserve it for display where needed. Episode numbering must come from an episode-number tag. |
| `itunes:owner`, `itunes:name`, `itunes:email` | Administrative contact for the feed. The debugger excludes these administrative details when sourcing public author credits. A public author or publisher needs independent attribution. [author](https://schema.org/author) |

## Podcast Namespace

The tables cover all 31 published elements besides the already-supported [`podcast:person`][person], including the deprecated plural artwork tag. Each tag links to its reviewed specification. A live item can carry normal item children. [Namespace inventory][namespace] · [Live item rules][live-item]

### Identity, organization, and artwork

| Tag | Suggested mapping |
| --- | --- |
| [`podcast:guid`][guid] | Use the channel’s UUIDv5 as a labeled `identifier` on `PodcastSeries`. The corresponding episode identifier comes from the ordinary RSS item `guid`. Preserve opaque strings and existing graph IDs. [identifier](https://schema.org/identifier) |
| [`podcast:episode`][episode] | Map the declared number to `episodeNumber`. Use an integer for whole numbers and text for values such as `"100.5"`. Keep a custom `display` label available as supplied. If both namespaces give different numbers, surface the discrepancy. [episodeNumber](https://schema.org/episodeNumber) |
| [`podcast:season`][season] | Create or reuse the same `partOfSeason` relationship as for iTunes. The optional `name` supplies the season’s actual title. Link the season back with `partOfSeries`. [PodcastSeason](https://schema.org/PodcastSeason) |
| [`podcast:image`][image] | For cover art, suggest an `ImageObject` with `contentUrl`, supplied MIME type, and known pixel dimensions. Preserve useful alt text as `description`. Choose according to `purpose` and media type. A video or a platform-specific banner needs separate handling. [ImageObject](https://schema.org/ImageObject) |
| [`podcast:images`][images] | Parse legacy `srcset` into individual image URLs with the declared widths. Use as fallback artwork and deduplicate against current artwork tags. [image](https://schema.org/image) |
| [`podcast:license`][license] | Use an explicit license URL or resolve a recognized namespace identifier to the exact license and version. Apply it to the covered audio/video. Reuse a channel-wide license on covered media unless an episode supplies its own. A custom abbreviation alone cannot supply a URL. [license](https://schema.org/license) |
| [`podcast:location`][location] | For `rel="subject"` or omitted `rel`, use `contentLocation`. For `rel="creator"`, use `locationCreated`. Build a `Place` with its name, supplied `geo` coordinates, and, when available, the corresponding OpenStreetMap URL and country. [contentLocation](https://schema.org/contentLocation) · [locationCreated](https://schema.org/locationCreated) |
| [`podcast:publisher`][publisher] | Resolve its nested publisher feed and identify the publishing `Organization` or `Person` before suggesting `publisher`. The child identifies a feed. A matching publisher website or reciprocal show listing helps establish the entity. [publisher](https://schema.org/publisher) |
| [`podcast:medium`][medium] | Use as a type hint. For example, `podcast`, `audiobook`, and `course` can distinguish `PodcastSeries`, `Audiobook`, and `Course` when the page describes that work. Publisher feeds and list variants such as `podcastL` or `mixed` need their own entities. [PodcastSeries](https://schema.org/PodcastSeries) |

### Media, accessibility, and live publishing

| Tag | Suggested mapping |
| --- | --- |
| [`podcast:transcript`][transcript] | Link an external transcript as a companion `CreativeWork` via episode `hasPart`. Group equivalent formats as `encoding` entries with `contentUrl`, `encodingFormat`, and known language. Keep translations distinct. Actual transcript text can populate `transcript` on an `AudioObject` or `VideoObject`. An explicit `rel="captions"` supports a linked `MediaObject` under that media object’s `caption`. [transcript](https://schema.org/transcript) · [caption](https://schema.org/caption) |
| [`podcast:chapters`][chapters] | The tag links to a chapter index. Read its entries before suggesting episode `hasPart` clips. Use chapter titles and numeric start offsets. An explicit end, the next boundary, or a known episode duration can supply a defensible end. Keep a chapter’s further-reading URL separate from its playback URL. [Clip](https://schema.org/Clip) |
| [`podcast:soundbite`][soundbite] | Create a `Clip` using the optional title, `startOffset = startTime`, and `endOffset = startTime + duration` in seconds. Link to the parent with `partOfEpisode`. Preserve fractional offsets. [startOffset](https://schema.org/startOffset) · [endOffset](https://schema.org/endOffset) |
| [`podcast:alternateEnclosure`][alternate-enclosure] | Use `encoding` for another rendition of the same work. Choose `AudioObject`, `VideoObject`, or `MediaObject` from MIME type. Carry supplied language, bitrate, height, and byte length with units. Use `rel` to distinguish supplementary material and merge duplicate renditions of the primary enclosure. [encoding](https://schema.org/encoding) · [MediaObject](https://schema.org/MediaObject) |
| [`podcast:source`][source] | Attach a direct playable/downloadable source to its parent rendition as `contentUrl`. Inspect `contentType` when the URI identifies a transport descriptor such as a torrent. Mirrors represent one rendition. [contentUrl](https://schema.org/contentUrl) |
| [`podcast:integrity`][integrity] | A valid SHA-256 SRI digest can supply `MediaObject.sha256` after decoding the base64 digest and rendering its 32 bytes as hexadecimal. Other digest algorithms and PGP signatures stay in their original format. [sha256](https://schema.org/sha256) |
| [`podcast:trailer`][trailer] | Use the media URL, title, MIME type, publication date, and scope. A series or season can include an audio promo via `hasPart`. Schema.org’s `trailer` expects a `VideoObject` and lists seasons and episodes among its domains. For a series-wide podcast promo, use `PodcastSeries.hasPart`. [trailer](https://schema.org/trailer) · [hasPart](https://schema.org/hasPart) |
| [`podcast:liveItem`][live-item] | On the matching work, use `publication` with a `BroadcastEvent`, `isLiveBroadcast: true`, and declared start/end times. The times can be scheduled. An ended live broadcast retains its original broadcast event. A later recording can carry its own media URL and publication date. [BroadcastEvent](https://schema.org/BroadcastEvent) |
| [`podcast:contentLink`][content-link] | Interpret the destination. A confirmed listening or viewing page can supply a `ListenAction` or `WatchAction` target. A public comment thread can supply `discussionUrl`. Keep the publisher’s link label when its purpose is ambiguous. [ListenAction](https://schema.org/ListenAction) · [WatchAction](https://schema.org/WatchAction) |
| [`podcast:updateFrequency`][update-frequency] | Explicit `complete="true"` supports the same completion status as iTunes. Preserve the human cadence and recurrence rule. Use an event `Schedule` only when modeling actual recurring publication events. Schema.org’s `broadcastFrequency` describes a channel or service. [Schedule](https://schema.org/Schedule) · [broadcastFrequency](https://schema.org/broadcastFrequency) |

### Links, funding, and feed operations

| Tag | Suggested mapping |
| --- | --- |
| [`podcast:funding`][funding] | An identifiable donation page supports `potentialAction` → `DonateAction` with the URL as `target`. Handle membership or store links according to their stated purpose. Schema.org `funding` describes a grant. [DonateAction](https://schema.org/DonateAction) · [funding](https://schema.org/funding) |
| [`podcast:socialInteract`][social-interact] | If the root post resolves to a public comment page, use its URL as `discussionUrl` on the corresponding work. An account URL or a protocol endpoint alone cannot identify that discussion page. [discussionUrl](https://schema.org/discussionUrl) |
| [`podcast:chat`][chat] | The server, protocol, account and room describe how to connect. Use `discussionUrl` only if a public web page for that work’s discussion is known. Preserve a room without a web page as feed metadata. [discussionUrl](https://schema.org/discussionUrl) |
| [`podcast:podroll`][podroll] | On a page that publishes the creator’s recommendations, represent the selections as an `ItemList` of identified shows. A recommendations page can use that list as its `mainEntity`. These are independently published shows. [ItemList](https://schema.org/ItemList) |
| [`podcast:remoteItem`][remote-item] | Resolve the feed GUID and optional item GUID, then use the parent’s meaning. A podroll entry is a recommendation, a publisher entry identifies a publisher feed, a list feed names its members, and a payment split references a payee’s work. Only some of these are editorial relationships. [ItemList](https://schema.org/ItemList) · [publisher](https://schema.org/publisher) |
| [`podcast:value`][value] | Payment protocol, method and suggested amount describe voluntary payments. Preserve as feed data. Inferring an episode price, sponsorship or paywall would add a claim the feed does not make. |
| [`podcast:valueRecipient`][value-recipient] | Payout addresses and percentages identify payment destinations. Use separate credit evidence before asserting an author or contributor. |
| [`podcast:valueTimeSplit`][value-time-split] | Timed changes in payout allocation belong to the payment data. They establish neither editorial chapter boundaries nor clip titles. |
| [`podcast:locked`][locked] | An instruction about importing the feed to another hosting provider. It supplies no license or audience-access claim. |
| [`podcast:block`][block] | A directory indexing instruction, optionally service-specific. Keep it at feed scope. |
| [`podcast:podping`][podping] | Feed-update notification capability. It supplies no release cadence or publication timestamp. |
| [`podcast:txt`][txt] | Interpret only a recognized purpose. Omit ownership tokens. The `ai-content` boolean alone is insufficient to choose a particular IPTC source type for an individual media asset. Preserve unknown purposes as feed data. [digitalSourceType](https://schema.org/digitalSourceType) |

The local parser also recognizes the proposed `podcast:follow`. If a publisher lists a verified public profile for this exact show, that URL can support `sameAs`. Subscription actions and search URLs have different meanings. Track this separately from the 32 published tags. [Proposal](https://github.com/Podcastindex-org/podcast-namespace/discussions/609) · [sameAs](https://schema.org/sameAs)

## Implementation status

- **Series and episode matching.** The debugger uses a channel GUID and deduplicated iTunes genre labels for the series. A unique item match by GUID, episode link, or enclosure URL supplies episode facts. Standard RSS title, publication date, description, and enclosure supplement the namespaced fields. [Feed fetcher](src/lib/feed-fetcher.ts) · [Episode matching](src/lib/episode-credits.ts)
- **Merging with the page.** Published values and graph identities are preserved. Equivalent genres, encodings, transcripts, and clips are merged in the page’s existing order. A disagreement about the episode number is reported in the analysis. Number validation accepts text, including decimal labels such as `"100.5"`. [Recommendation engine](src/lib/recommendation-engine.ts) · [Feed property merging](src/lib/merge-feed-properties.ts)
- **Chapters and transcripts.** The debugger reads inline Podlove chapters or a linked Podcast Namespace chapter file. It groups transcript encodings by language and attaches explicitly identified caption files to the audio or video enclosure. [Episode mappings](src/lib/feed-schema.ts)
- **Further mappings.** Before adding channel content ratings, preserve the distinction between a supplied `false` flag and the parser’s default. Publisher identity, licensing, alternate enclosures, and the remaining conditional mappings are described in the tables above. [Feed parser](../podlink-parser/src/parser/feed-parser.ts)

[apple]: https://help.apple.com/itc/podcasts_connect/en.lproj/itcb54353390.html
[namespace]: https://podcasting2.org/docs/podcast-namespace
[episode-schema]: https://schema.org/PodcastEpisode
[alternate-enclosure]: https://github.com/Podcastindex-org/podcast-namespace/blob/d4036dcb1047ad654682e1142734e3acf2c13f37/docs/tags/alternate-enclosure.md
[block]: https://github.com/Podcastindex-org/podcast-namespace/blob/d4036dcb1047ad654682e1142734e3acf2c13f37/docs/tags/block.md
[chapters]: https://github.com/Podcastindex-org/podcast-namespace/blob/d4036dcb1047ad654682e1142734e3acf2c13f37/docs/tags/chapters.md
[chat]: https://github.com/Podcastindex-org/podcast-namespace/blob/d4036dcb1047ad654682e1142734e3acf2c13f37/docs/tags/chat.md
[content-link]: https://github.com/Podcastindex-org/podcast-namespace/blob/d4036dcb1047ad654682e1142734e3acf2c13f37/docs/tags/content-link.md
[episode]: https://github.com/Podcastindex-org/podcast-namespace/blob/d4036dcb1047ad654682e1142734e3acf2c13f37/docs/tags/episode.md
[funding]: https://github.com/Podcastindex-org/podcast-namespace/blob/d4036dcb1047ad654682e1142734e3acf2c13f37/docs/tags/funding.md
[guid]: https://github.com/Podcastindex-org/podcast-namespace/blob/d4036dcb1047ad654682e1142734e3acf2c13f37/docs/tags/guid.md
[image]: https://github.com/Podcastindex-org/podcast-namespace/blob/d4036dcb1047ad654682e1142734e3acf2c13f37/docs/tags/image.md
[images]: https://github.com/Podcastindex-org/podcast-namespace/blob/d4036dcb1047ad654682e1142734e3acf2c13f37/docs/tags/images-%28deprecated%29.md
[integrity]: https://github.com/Podcastindex-org/podcast-namespace/blob/d4036dcb1047ad654682e1142734e3acf2c13f37/docs/tags/integrity.md
[license]: https://github.com/Podcastindex-org/podcast-namespace/blob/d4036dcb1047ad654682e1142734e3acf2c13f37/docs/tags/license.md
[live-item]: https://github.com/Podcastindex-org/podcast-namespace/blob/d4036dcb1047ad654682e1142734e3acf2c13f37/docs/tags/live-item.md
[location]: https://github.com/Podcastindex-org/podcast-namespace/blob/d4036dcb1047ad654682e1142734e3acf2c13f37/docs/tags/location.md
[locked]: https://github.com/Podcastindex-org/podcast-namespace/blob/d4036dcb1047ad654682e1142734e3acf2c13f37/docs/tags/locked.md
[medium]: https://github.com/Podcastindex-org/podcast-namespace/blob/d4036dcb1047ad654682e1142734e3acf2c13f37/docs/tags/medium.md
[person]: https://github.com/Podcastindex-org/podcast-namespace/blob/d4036dcb1047ad654682e1142734e3acf2c13f37/docs/tags/person.md
[podping]: https://github.com/Podcastindex-org/podcast-namespace/blob/d4036dcb1047ad654682e1142734e3acf2c13f37/docs/tags/podping.md
[podroll]: https://github.com/Podcastindex-org/podcast-namespace/blob/d4036dcb1047ad654682e1142734e3acf2c13f37/docs/tags/podroll.md
[publisher]: https://github.com/Podcastindex-org/podcast-namespace/blob/d4036dcb1047ad654682e1142734e3acf2c13f37/docs/tags/publisher.md
[remote-item]: https://github.com/Podcastindex-org/podcast-namespace/blob/d4036dcb1047ad654682e1142734e3acf2c13f37/docs/tags/remote-item.md
[season]: https://github.com/Podcastindex-org/podcast-namespace/blob/d4036dcb1047ad654682e1142734e3acf2c13f37/docs/tags/season.md
[social-interact]: https://github.com/Podcastindex-org/podcast-namespace/blob/d4036dcb1047ad654682e1142734e3acf2c13f37/docs/tags/social-interact.md
[soundbite]: https://github.com/Podcastindex-org/podcast-namespace/blob/d4036dcb1047ad654682e1142734e3acf2c13f37/docs/tags/soundbite.md
[source]: https://github.com/Podcastindex-org/podcast-namespace/blob/d4036dcb1047ad654682e1142734e3acf2c13f37/docs/tags/source.md
[trailer]: https://github.com/Podcastindex-org/podcast-namespace/blob/d4036dcb1047ad654682e1142734e3acf2c13f37/docs/tags/trailer.md
[transcript]: https://github.com/Podcastindex-org/podcast-namespace/blob/d4036dcb1047ad654682e1142734e3acf2c13f37/docs/tags/transcript.md
[txt]: https://github.com/Podcastindex-org/podcast-namespace/blob/d4036dcb1047ad654682e1142734e3acf2c13f37/docs/tags/txt.md
[update-frequency]: https://github.com/Podcastindex-org/podcast-namespace/blob/d4036dcb1047ad654682e1142734e3acf2c13f37/docs/tags/update-frequency.md
[value-recipient]: https://github.com/Podcastindex-org/podcast-namespace/blob/d4036dcb1047ad654682e1142734e3acf2c13f37/docs/tags/value-recipient.md
[value-time-split]: https://github.com/Podcastindex-org/podcast-namespace/blob/d4036dcb1047ad654682e1142734e3acf2c13f37/docs/tags/value-time-split.md
[value]: https://github.com/Podcastindex-org/podcast-namespace/blob/d4036dcb1047ad654682e1142734e3acf2c13f37/docs/tags/value.md
