<?php
/**
 * Plugin Name:       Grace Live
 * Description:       Plays the church's own live stream, sent from OBS to the church server, on the website. Put [grace_live] where the player should go. While the church isn't live it can show another player (Twitch, YouTube) or a short note.
 * Version:           1.0.0
 * Requires at least: 5.8
 * Requires PHP:      7.4
 * Author:            Grace Covenant Church
 * License:           GPL-2.0-or-later
 * Text Domain:       grace-live
 */

if (!defined('ABSPATH')) {
	exit;
}

const GRACE_LIVE_VERSION = '1.0.0';

function grace_live_defaults() {
	return array(
		'src'      => '',
		'api'      => '',
		'key'      => '',
		'fallback' => '',
		'title'    => '',
		'offline'  => 'We’re not live right now. Join us for worship on the Lord’s Day.',
	);
}

function grace_live_options() {
	$saved = get_option('grace_live', array());
	return wp_parse_args(is_array($saved) ? $saved : array(), grace_live_defaults());
}

add_action('wp_enqueue_scripts', function () {
	$base = plugin_dir_url(__FILE__);
	wp_register_script('grace-live-hls', $base . 'hls.light.min.js', array(), '1.7.5', true);
	wp_register_script('grace-live', $base . 'grace-live.js', array('grace-live-hls'), GRACE_LIVE_VERSION, true);
});

/**
 * [grace_live] uses the settings page; any of them can be given here instead, e.g.
 * [grace_live fallback="https://player.twitch.tv/?channel=example&parent=example.org"]
 */
add_shortcode('grace_live', function ($atts) {
	$a = shortcode_atts(grace_live_options(), $atts, 'grace_live');
	wp_enqueue_script('grace-live');
	$attrs = '';
	foreach (array('src', 'api', 'fallback') as $k) {
		if ($a[$k] !== '') {
			$attrs .= sprintf(' data-%s="%s"', $k, esc_url($a[$k]));
		}
	}
	foreach (array('key', 'title', 'offline') as $k) {
		if ($a[$k] !== '') {
			$attrs .= sprintf(' data-%s="%s"', $k, esc_attr($a[$k]));
		}
	}
	$link = $a['src'] !== '' ? sprintf('<a href="%s">%s</a>', esc_url($a['src']), esc_html__('Open the live stream', 'grace-live')) : '';
	return '<div class="grace-live"' . $attrs . '><noscript>' . $link . '</noscript></div>';
});

/* Settings → Grace Live */

add_action('admin_init', function () {
	register_setting('grace_live', 'grace_live', array(
		'type'              => 'array',
		'sanitize_callback' => function ($in) {
			$in  = is_array($in) ? $in : array();
			$out = grace_live_defaults();
			foreach (array('src', 'api', 'fallback') as $k) {
				$out[$k] = isset($in[$k]) ? esc_url_raw(trim($in[$k]), array('https', 'http')) : '';
			}
			$out['key']     = isset($in['key']) ? sanitize_text_field($in['key']) : '';
			$out['title']   = isset($in['title']) ? sanitize_text_field($in['title']) : '';
			$out['offline'] = isset($in['offline']) ? sanitize_textarea_field($in['offline']) : $out['offline'];
			return $out;
		},
		'default'           => grace_live_defaults(),
	));
});

add_action('admin_menu', function () {
	add_options_page('Grace Live', 'Grace Live', 'manage_options', 'grace-live', 'grace_live_settings_page');
});

add_filter('plugin_action_links_' . plugin_basename(__FILE__), function ($links) {
	array_unshift($links, '<a href="' . esc_url(admin_url('options-general.php?page=grace-live')) . '">' . esc_html__('Settings', 'grace-live') . '</a>');
	return $links;
});

function grace_live_settings_page() {
	if (!current_user_can('manage_options')) {
		return;
	}
	$o      = grace_live_options();
	$fields = array(
		'src'      => array('Stream address (HLS)', 'url', 'https://live.example.org/church/index.m3u8', 'Where the church server’s video is reached from the internet. The app’s Live streaming screen shows it as the playback address.'),
		'api'      => array('App server (optional)', 'url', 'https://app.example.org', 'With the key below, the website asks the app whether the church is live and uses the title and address set there. Leave both empty to just look for the stream.'),
		'key'      => array('App server’s public key (optional)', 'text', '', 'The publishable (anon) key the app itself uses. Never the service key.'),
		'fallback' => array('While not live, show (optional)', 'url', 'https://player.twitch.tv/?channel=example&parent=example.org', 'Another player to show while the church isn’t live on its own server, e.g. the Twitch or YouTube player that’s on the site now.'),
		'title'    => array('Title', 'text', 'Lord’s Day Worship', 'Shown under the player. The app’s title is used instead when the app server is set.'),
	);
	?>
	<div class="wrap">
		<h1>Grace Live</h1>
		<p>Put <code>[grace_live]</code> on any page (in Elementor, use a Shortcode widget). It shows the church’s live stream while OBS is sending to the church server, and what’s set below the rest of the time.</p>
		<form method="post" action="options.php">
			<?php settings_fields('grace_live'); ?>
			<table class="form-table" role="presentation">
				<?php foreach ($fields as $k => $f) : ?>
					<tr>
						<th scope="row"><label for="grace-live-<?php echo esc_attr($k); ?>"><?php echo esc_html($f[0]); ?></label></th>
						<td>
							<input class="regular-text code" type="<?php echo esc_attr($f[1]); ?>" id="grace-live-<?php echo esc_attr($k); ?>" name="grace_live[<?php echo esc_attr($k); ?>]" value="<?php echo esc_attr($o[$k]); ?>" placeholder="<?php echo esc_attr($f[2]); ?>" />
							<p class="description"><?php echo esc_html($f[3]); ?></p>
						</td>
					</tr>
				<?php endforeach; ?>
				<tr>
					<th scope="row"><label for="grace-live-offline">While not live, say</label></th>
					<td>
						<textarea class="large-text" rows="2" id="grace-live-offline" name="grace_live[offline]"><?php echo esc_textarea($o['offline']); ?></textarea>
						<p class="description">Shown when there’s no other player to show.</p>
					</td>
				</tr>
			</table>
			<?php submit_button(); ?>
		</form>
		<?php if ($o['src'] !== '' || ($o['api'] !== '' && $o['key'] !== '')) : ?>
			<h2>Preview</h2>
			<div style="max-width:720px">
				<?php
				wp_enqueue_script('grace-live-hls', plugin_dir_url(__FILE__) . 'hls.light.min.js', array(), '1.7.5', true);
				wp_enqueue_script('grace-live', plugin_dir_url(__FILE__) . 'grace-live.js', array('grace-live-hls'), GRACE_LIVE_VERSION, true);
				echo do_shortcode('[grace_live]');
				?>
			</div>
		<?php endif; ?>
	</div>
	<?php
}
