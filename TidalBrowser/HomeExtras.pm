package Plugins::TidalBrowser::HomeExtras;

# Material Skin Home shelves for the TIDAL page: the TIDAL plugin's own My Mix and Moods (its HomeExtras.pm), with its titles
# and lists, and the suggested new albums from its Home. Each has its own tag (TidalBrowserExtras<list>), so the page can
# tell a tap on one of its tiles and open on it.

use strict;

use Plugins::TIDAL::HomeExtras;

use constant ICON => 'plugins/TidalBrowser/html/images/TidalBrowserIcon_svg.png';

sub initPlugin {
	Plugins::TidalBrowser::HomeAlbums->initPlugin();
	Plugins::TidalBrowser::HomeMix->initPlugin();
	Plugins::TidalBrowser::HomeMoods->initPlugin();
}

1;

package Plugins::TidalBrowser::HomeBase;

# TIDAL's own shelf, for its handleExtra: a tile with no picture shows the TIDAL icon.
use base qw(Plugins::TIDAL::HomeExtraBase);

sub initPlugin {
	my ($class, %args) = @_;

	my $list = $args{list};

	# (Material's initPlugin: TIDAL's would give the shelf TIDAL's tag)
	$class->Plugins::MaterialSkin::HomeExtraBase::initPlugin(
		feed  => $args{feed} || sub { Plugins::TIDAL::HomeExtraBase::handleFeed($list, @_) },
		tag   => "TidalBrowserExtras${list}",
		extra => {
			title => $args{title},
			icon  => Plugins::TidalBrowser::HomeExtras::ICON,
			needsPlayer => 1,
		}
	);
}

1;

package Plugins::TidalBrowser::HomeAlbums;
use base qw(Plugins::TidalBrowser::HomeBase);

sub initPlugin { shift->SUPER::initPlugin(title => 'PLUGIN_TIDALBROWSER_NEW_ALBUMS', list => 'albums', feed => \&newAlbums) }

# All of TIDAL's Suggested new albums (Plugin.pm's wholeRow).
sub newAlbums {
	my ($client, $cb, $args) = @_;

	return Plugins::TIDAL::Plugin::handleFeed($client, $cb, $args) unless Plugins::TIDAL::API->getSomeUserId();

	Plugins::TidalBrowser::Plugin::wholeRow($client, $cb, $args, { path => 'home/pages/NEW_ALBUM_SUGGESTIONS/view-all', type => 'HORIZONTAL_LIST' });
}

1;

package Plugins::TidalBrowser::HomeMix;
use base qw(Plugins::TidalBrowser::HomeBase);
sub initPlugin { shift->SUPER::initPlugin(title => 'PLUGIN_TIDAL_MY_MIX', list => 'mix') }
1;

package Plugins::TidalBrowser::HomeMoods;
use base qw(Plugins::TidalBrowser::HomeBase);
sub initPlugin { shift->SUPER::initPlugin(title => 'PLUGIN_TIDAL_MOODS', list => 'moods') }
1;
