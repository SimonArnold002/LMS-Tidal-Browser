package Plugins::TidalBrowser::Plugin;

# TIDAL Browser: the TIDAL plugin's catalogue as a page inside Material Skin (6.5.1+). The TIDAL plugin does the reading; this
# one gives Material the page (page.js), and the app entry and the Home shelves (HomeExtras.pm) that open it. Tapping TIDAL
# itself still gives TIDAL's own menu.

use strict;
use base qw(Slim::Plugin::OPMLBased);

use HTML::Entities qw(decode_entities);
use URI;

use Slim::Utils::Log;
use Slim::Utils::PluginManager;
use Slim::Utils::Prefs;
use Slim::Utils::Strings qw(cstring);

# The last TIDAL plugin release the page was checked against (its menus are read by row text and order).
use constant TIDAL_TESTED => '1.11.1';

my $log = Slim::Utils::Log->addLogCategory({
	category     => 'plugin.tidalbrowser',
	defaultLevel => 'WARN',
	description  => 'PLUGIN_TIDALBROWSER',
});

sub initPlugin {
	my $class = shift;

	$class->SUPER::initPlugin(
		feed   => \&handleFeed,
		tag    => 'tidalbrowser',
		menu   => 'radios',
		is_app => 1,
	);
}

sub postinitPlugin {
	my $class = shift;

	my $tidal = Slim::Utils::PluginManager->isEnabled('Plugins::TIDAL::Plugin');
	my $version = $tidal && (Slim::Utils::PluginManager->dataForPlugin('Plugins::TIDAL::Plugin') || {})->{version} || '';
	if (!$tidal) {
		$log->warn('The TIDAL plugin is not enabled: TIDAL Browser has nothing to show');
	} elsif ($version ne TIDAL_TESTED) {
		$log->warn("TIDAL plugin $version; TIDAL Browser was last checked against " . TIDAL_TESTED);
	}
	markHiRes() if $tidal;

	return unless Slim::Utils::PluginManager->isEnabled('Plugins::MaterialSkin::Plugin');

	# The page and its look: loaded into Material's own page (plain subs: called as functions). Material before 6.5.1 can't load it.
	return unless Plugins::MaterialSkin::Plugin->can('registerPluginJS');
	Plugins::MaterialSkin::Plugin::registerPluginJS('plugins/TidalBrowser/html/page/page.js?r=' . $class->_pluginDataFor('version'));
	Plugins::MaterialSkin::Plugin::registerPluginCSS('plugins/TidalBrowser/html/page/page.css?r=' . $class->_pluginDataFor('version'));

	if ($tidal && Plugins::MaterialSkin::Plugin->can('registerHomeExtra')) {
		eval {
			require Plugins::TidalBrowser::HomeExtras;
			Plugins::TidalBrowser::HomeExtras->initPlugin();
		};
		$log->error("Could not load TIDAL Browser's Home shelves: $@") if $@;
	}
}

# TIDAL's Hi-Res and Lossless tags, which its plugin leaves out of its album and song rows: the better one put in their More's
# params, for the page's badge and an album's details.
sub markHiRes {
	no strict 'refs';
	no warnings 'redefine';

	my $songs = \&Plugins::TIDAL::API::cacheTrackMetadata;   # (its songs lose the tag here)
	*Plugins::TIDAL::API::cacheTrackMetadata = sub {
		my %tags = map { my $song = $_->{item} || $_; $song->{id} => $song->{mediaMetadata} } @{$_[1] || []};
		return [ map { +{ %$_, mediaMetadata => $tags{$_->{id}} } } @{$songs->(@_)} ];
	};
	foreach my $name ('Plugins::TIDAL::Plugin::_renderAlbum', 'Plugins::TIDAL::Plugin::_renderTrack') {
		my $render = \&$name;
		*$name = sub {
			my $row = $render->(@_);
			my %tags = map { $_ => 1 } @{($_[0]->{mediaMetadata} || {})->{tags} || []};
			my $format = $tags{HIRES_LOSSLESS} ? 'hires' : $tags{LOSSLESS} ? 'lossless' : '';
			$row->{itemActions}->{info}->{fixedParams}->{$format} = 1 if $format;
			return $row;
		};
	}
}

# What Material shows under the page, and every other skin or app shows instead of it: why there is no page. Asked by the page
# for a part of Home, an artist, an album, a mix, a playlist, the saved mixes, a biography or a review: that.
sub handleFeed {
	my ($client, $cb, $args) = @_;

	my $tidal = Slim::Utils::PluginManager->isEnabled('Plugins::TIDAL::Plugin');
	my $p = $args->{params};
	if ($tidal) {
		return homePart($client, $cb, $args) if $p->{part};
		return artistById($client, $cb, $args) if $p->{artist};
		return songsById($client, $cb, $args, 'album', \&Plugins::TIDAL::Plugin::getAlbum) if $p->{album};
		return songsById($client, $cb, $args, 'mix', \&Plugins::TIDAL::Plugin::getMix) if $p->{mix};
		return playlistById($client, $cb, $args) if $p->{playlist};
		return savedMixes($client, $cb) if $p->{mixes};
		return tidalText($client, $cb, "/artists/$p->{bio}/bio") if $p->{bio};
		return tidalText($client, $cb, "/albums/$p->{review}/review") if $p->{review};
	}

	my $why = $tidal ? 'PLUGIN_TIDALBROWSER_NEEDS_MATERIAL' : 'PLUGIN_TIDALBROWSER_NEEDS_TIDAL';

	$cb->({ items => [{ name => cstring($client, $why), type => 'text' }] });
}

# One part of TIDAL's Home: For You ("you") or Staff Picks ("staff"). The TIDAL plugin's own two reads, which its Home joins
# (its API's home), kept apart; each row is opened by the TIDAL plugin.
sub homePart {
	my ($client, $cb, $args) = @_;

	my $part = $args->{params}->{part};
	return Plugins::TIDAL::Plugin::handleFeed($client, $cb, $args) unless Plugins::TIDAL::API->getSomeUserId();

	# query: LMS adds the part to every row's commands, so a row opens from this same list
	my $rows = sub { $cb->({ query => { part => $part }, items => [ map { {
		name        => $_->{title},
		type        => 'link',
		url         => $_->{type} eq 'HIGHLIGHT_MODULE' ? \&Plugins::TIDAL::Plugin::getHighlights : $_->{viewAll} ? \&youRow : \&Plugins::TIDAL::Plugin::getModule,
		passthrough => [{ module => $_ }],
	} } grep { $_->{type} eq 'HIGHLIGHT_MODULE' || $_->{type} =~ Plugins::TIDAL::Plugin::MODULE_MATCH_REGEX() } @{$_[0]} ] }) };

	my $api = Plugins::TIDAL::Plugin::getAPIHandler($client);
	$api->homeFeed(sub {
		my $you = shift;
		# TIDAL's order, but its suggested new albums right under its Custom mixes
		my %first = (DAILY_MIXES => 1, NEW_ALBUM_SUGGESTIONS => 2);
		return $rows->([ sort { ($first{$a->{moduleId} || ''} || 3) <=> ($first{$b->{moduleId} || ''} || 3) } @$you ]) if $part eq 'you';

		my %titles = map { $_->{title} => 1 } grep { $_->{title} } @$you;
		$api->page(sub { $rows->([ grep { !$titles{$_->{title}} } @{$_[0]} ]) }, 'pages/home');
	});
}

# A row of For You: the TIDAL plugin's own list of it, under a View all as that plugin puts on Staff Picks' rows (its getModule).
sub youRow {
	my ($client, $cb, $args, $params) = @_;

	Plugins::TIDAL::Plugin::getModule($client, sub {
		my $feed = shift;
		$cb->({ items => [ {
			name        => 'View all',
			type        => 'link',
			image       => Plugins::TIDAL::Plugin->_pluginDataFor('icon'),
			url         => \&wholeRow,
			passthrough => [{ path => $params->{module}->{viewAll}, type => $params->{module}->{type} }],
		}, @{$feed->{items}} ] });
	}, $args, $params);
}

# All of a row of For You, from the address TIDAL gives with it (path), which the TIDAL plugin leaves out: asked for as that
# plugin asks for the rows (its API's homeFeed), and listed by it.
sub wholeRow {
	my ($client, $cb, $args, $params) = @_;

	my $uri = URI->new($params->{path});
	Plugins::TIDAL::Plugin::getAPIHandler($client)->_get(Plugins::TIDAL::API::LURL() . '/' . $uri->path, sub {
		my @items = map {
			my $item = $_->{data};
			$item->{title} ||= $item->{titleTextInfo}->{text} if $item->{titleTextInfo};
			$item;
		} @{ ($_[0] || {})->{items} || [] };
		Plugins::TIDAL::Plugin::getModule($client, $cb, $args, { module => { type => $params->{type}, items => \@items } });
	}, {
		$uri->query_form,
		_ttl       => Plugins::TIDAL::API::DYNAMIC_TTL(),
		_personal  => 1,
		deviceType => 'BROWSER',
		platform   => 'WEB',
		locale     => lc(preferences('server')->get('language')),
	}, {
		'x-tidal-client-version' => '2025.4.15',
	});
}

# An artist by its id: the TIDAL plugin's own row for it. Its tidal_browse command isn't used: that holds
# one artist or album a player, so the page's rows of an artist opened before would open the last one's.
sub artistById {
	my ($client, $cb, $args) = @_;

	my $id = $args->{params}->{artist};
	my $done = sub { $cb->({ %{$_[0]}, query => { artist => $id } }) };
	return Plugins::TIDAL::Plugin::getArtist($client, $done, $args, { artistId => $id }) unless defined $args->{params}->{item_id};

	# Its menu needs the id alone: TIDAL is asked for the artist only when the mix is opened.
	my $artist = Plugins::TIDAL::Plugin::_renderArtist($client, { id => $id, mixes => { ARTIST_MIX => '' } });
	my ($mix) = grep { $_->{favorites_url} } @{$artist->{items}};
	delete $mix->{favorites_url};
	$mix->{url} = sub {
		my ($client, $cb, $args) = @_;
		Plugins::TIDAL::Plugin::getAPIHandler($client)->getArtist(sub {
			my $mixId = ($_[0]->{mixes} || {})->{ARTIST_MIX} || return $cb->({ items => [] });
			Plugins::TIDAL::Plugin::getMix($client, $cb, $args, { id => $mixId });
		}, $id);
	};
	$done->({ items => [$artist] });
}

# An album or a mix by its id: the TIDAL plugin's own list of its songs (its getAlbum, its getMix).
sub songsById {
	my ($client, $cb, $args, $type, $read) = @_;

	my $id = $args->{params}->{$type};
	$read->($client, sub { $cb->({ %{$_[0]}, query => { $type => $id } }) }, $args, { id => $id });
}

# A playlist by its id: its songs, and its creator, as the TIDAL plugin offers Remove from playlist on your own; read together.
sub playlistById {
	my ($client, $cb, $args) = @_;

	my $id = $args->{params}->{playlist};
	my $api = Plugins::TIDAL::Plugin::getAPIHandler($client);
	my ($creator, $songs);
	my $done = sub {
		return unless defined $creator && $songs;
		$cb->({ query => { playlist => $id }, items => Plugins::TIDAL::Plugin::_renderTracks($songs, $creator eq $api->userId ? { playlistId => $id } : undef) });
	};
	$api->playlistData(sub { $creator = (($_[0] || {})->{creator} || {})->{id} || 0; $done->() }, $id);
	$api->playlist(sub { $songs = $_[0]; $done->() }, $id);
}

# The mixes saved in TIDAL's Collection, which the TIDAL plugin doesn't list: one row that opens them.
sub savedMixes {
	my ($client, $cb) = @_;

	$cb->({ query => { mixes => 1 }, items => [{ name => cstring($client, 'PLUGIN_TIDALBROWSER_MIXES'), type => 'link', url => sub {
		my ($client, $cb) = @_;
		Plugins::TIDAL::Plugin::getAPIHandler($client)->_get('https://api.tidal.com/v2/favorites/mixes', sub {
			$cb->({ items => [ map { Plugins::TIDAL::Plugin::_renderMix($client, $_) } @{ ($_[0] || {})->{items} || [] } ] });
		}, { _nocache => 1, limit => 50 });
	} }] });
}

# TIDAL's biography of an artist or review of an album, which the TIDAL plugin doesn't show, as plain text; nothing when
# TIDAL has none.
sub tidalText {
	my ($client, $cb, $path) = @_;

	Plugins::TIDAL::Plugin::getAPIHandler($client)->_get($path, sub {
		my $text = ($_[0] || {})->{text} || '';
		$text =~ s{\[wimpLink[^\]]*\](.*?)\[/wimpLink\]}{$1}gs;   # [wimpLink artistId="1"]Name[/wimpLink]
		$text =~ s{<br\s*/?>}{\n}gi;
		$text =~ s{<[a-zA-Z/][^>]*>}{}g;
		decode_entities($text);
		$text =~ s/^\s+|\s+$//g;
		$cb->({ items => $text ? [{ name => $text, type => 'textarea' }] : [] });
	});
}

sub getDisplayName { 'PLUGIN_TIDALBROWSER' }

1;
