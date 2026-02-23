const {
  Client,
  GatewayIntentBits,
  SlashCommandBuilder,
  REST,
  Routes,
  EmbedBuilder,
  PermissionFlagsBits,
} = require('discord.js');

const {
  joinVoiceChannel,
  createAudioPlayer,
  createAudioResource,
  AudioPlayerStatus,
  StreamType,
} = require('@discordjs/voice');

const ytSearch = require('yt-search');
const ytdlp = require('yt-dlp-exec');

// ===========================
//   CONFIG - Railway uses env
// ===========================
const TOKEN = process.env.TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;

if (!TOKEN || !CLIENT_ID) {
  console.error('❌ Missing TOKEN or CLIENT_ID in environment variables!');
  process.exit(1);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMembers,
  ],
});

// Music queue per guild
const queues = new Map();

// ===========================
//     SLASH COMMANDS DEF
// ===========================
const commands = [
  // 🎵 MUSIC
  new SlashCommandBuilder().setName('music').setDescription('🎵 Search & play music in VC')
    .addStringOption(o => o.setName('song').setDescription('Song name or YouTube URL').setRequired(true)),
  new SlashCommandBuilder().setName('skip').setDescription('⏭️ Skip current song'),
  new SlashCommandBuilder().setName('stop').setDescription('⏹️ Stop music & leave VC'),
  new SlashCommandBuilder().setName('queue').setDescription('📋 Show the song queue'),
  new SlashCommandBuilder().setName('pause').setDescription('⏸️ Pause the music'),
  new SlashCommandBuilder().setName('resume').setDescription('▶️ Resume the music'),
  new SlashCommandBuilder().setName('nowplaying').setDescription('🎵 Show current playing song'),

  // 🛠️ UTILITY
  new SlashCommandBuilder().setName('help').setDescription('📖 Show all commands'),
  new SlashCommandBuilder().setName('ping').setDescription('🏓 Check bot latency'),
  new SlashCommandBuilder().setName('uptime').setDescription('⏱️ How long the bot has been running'),
  new SlashCommandBuilder().setName('uid').setDescription('🪪 Get your user ID'),
  new SlashCommandBuilder().setName('avatar').setDescription('🖼️ Get a user avatar')
    .addUserOption(o => o.setName('user').setDescription('User to get avatar of')),
  new SlashCommandBuilder().setName('serverinfo').setDescription('📊 Show server info'),
  new SlashCommandBuilder().setName('userinfo').setDescription('👤 Show user info')
    .addUserOption(o => o.setName('user').setDescription('User to get info of')),

  // 🎉 FUN
  new SlashCommandBuilder().setName('joke').setDescription('😂 Get a random joke'),
  new SlashCommandBuilder().setName('fact').setDescription('🤓 Get a random fun fact'),
  new SlashCommandBuilder().setName('8ball').setDescription('🎱 Ask the magic 8ball')
    .addStringOption(o => o.setName('question').setDescription('Your question').setRequired(true)),
  new SlashCommandBuilder().setName('coinflip').setDescription('🪙 Flip a coin'),
  new SlashCommandBuilder().setName('roll').setDescription('🎲 Roll a dice')
    .addIntegerOption(o => o.setName('sides').setDescription('Number of sides (default: 6)')),

  // ⚙️ ADMIN
  new SlashCommandBuilder().setName('kick').setDescription('👢 Kick a member')
    .addUserOption(o => o.setName('user').setDescription('User to kick').setRequired(true))
    .addStringOption(o => o.setName('reason').setDescription('Reason for kick'))
    .setDefaultMemberPermissions(PermissionFlagsBits.KickMembers),
  new SlashCommandBuilder().setName('ban').setDescription('🔨 Ban a member')
    .addUserOption(o => o.setName('user').setDescription('User to ban').setRequired(true))
    .addStringOption(o => o.setName('reason').setDescription('Reason for ban'))
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers),
  new SlashCommandBuilder().setName('clear').setDescription('🧹 Clear messages')
    .addIntegerOption(o => o.setName('amount').setDescription('Number of messages to delete (1-100)').setRequired(true))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
].map(cmd => cmd.toJSON());

// ===========================
//     REGISTER COMMANDS
// ===========================
async function registerCommands() {
  const rest = new REST({ version: '10' }).setToken(TOKEN);
  try {
    console.log('⏳ Registering slash commands...');
    await rest.put(Routes.applicationCommands(CLIENT_ID), { body: commands });
    console.log('✅ Slash commands registered!');
  } catch (err) {
    console.error('❌ Failed to register commands:', err);
  }
}

// ===========================
//        HELPERS
// ===========================
function embed(color, title, description) {
  return new EmbedBuilder().setColor(color).setTitle(title).setDescription(description).setTimestamp();
}

function getQueue(guildId) {
  if (!queues.has(guildId)) {
    queues.set(guildId, { songs: [], player: null, connection: null });
  }
  return queues.get(guildId);
}

async function searchYT(query) {
  const results = await ytSearch(query);
  return results.videos[0];
}

async function playNext(guildId, textChannel) {
  const q = queues.get(guildId);
  if (!q || q.songs.length === 0) {
    q?.connection?.destroy();
    queues.delete(guildId);
    return;
  }

  const song = q.songs[0];

  try {
    const subprocess = ytdlp.exec(song.url, {
      output: '-',
      format: 'bestaudio[ext=webm]/bestaudio/best',
      quiet: true,
      noWarnings: true,
    });

    const resource = createAudioResource(subprocess.stdout, {
      inputType: StreamType.WebmOpus,
    });

    q.player.play(resource);

    textChannel.send({
      embeds: [embed('#00ff99', '🎵 Now Playing',
        `**${song.title}**\n⏱️ Duration: ${song.duration}\n👤 ${song.author}\n🔗 [Link](${song.url})`)],
    });

    q.player.once(AudioPlayerStatus.Idle, () => {
      q.songs.shift();
      playNext(guildId, textChannel);
    });

    q.player.on('error', err => {
      console.error('Player error:', err.message);
      q.songs.shift();
      playNext(guildId, textChannel);
    });

  } catch (err) {
    console.error('Playback error:', err.message);
    q.songs.shift();
    playNext(guildId, textChannel);
  }
}

// ===========================
//       FUN DATA
// ===========================
const jokes = [
  "Why don't scientists trust atoms? Because they make up everything! 😄",
  "Why do programmers prefer dark mode? Because light attracts bugs! 💻🐛",
  "I told my wife she was drawing her eyebrows too high. She looked surprised. 😂",
  "Why did the scarecrow win an award? He was outstanding in his field! 🌾",
  "What do you call cheese that isn't yours? Nacho cheese! 🧀",
  "Why can't your nose be 12 inches long? Because then it'd be a foot! 👃",
  "What do you call a fake noodle? An impasta! 🍝",
  "Why did the bicycle fall over? It was two-tired! 🚲",
  "I'm reading a book about anti-gravity. It's impossible to put down! 📚",
  "I used to hate facial hair but then it grew on me. 🧔",
];

const facts = [
  "🌍 The world's largest desert is Antarctica, not the Sahara!",
  "🐙 Octopuses have three hearts and blue blood!",
  "🍯 Honey never spoils — 3000-year-old honey was found in Egyptian tombs!",
  "🌙 A day on Venus is longer than a year on Venus!",
  "🦈 Sharks are older than trees — they've existed for over 400 million years!",
  "🐘 Elephants are the only animals that can't jump!",
  "💤 Humans spend about 1/3 of their life sleeping!",
  "🌊 The ocean produces over 50% of the world's oxygen!",
  "🧠 Your brain generates enough electricity to power a small light bulb!",
  "🦋 Butterflies taste with their feet!",
  "🐬 Dolphins have names for each other!",
  "⚡ Lightning strikes the Earth about 100 times per second!",
];

const eightBall = [
  '✅ It is certain.', '✅ Without a doubt.', '✅ Yes, definitely!',
  '✅ You may rely on it.', '✅ Signs point to yes.',
  '🤔 Reply hazy, try again.', '🤔 Ask again later.',
  '🤔 Better not tell you now.', '🤔 Cannot predict now.',
  '❌ Don\'t count on it.', '❌ My reply is no.',
  '❌ My sources say no.', '❌ Very doubtful.', '❌ Outlook not so good.',
];

// ===========================
//   INTERACTION HANDLER
// ===========================
client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  const { commandName, guild, member, channel, user } = interaction;

  // ─── 🎵 MUSIC ───────────────────────────────────────────

  if (commandName === 'music') {
    const query = interaction.options.getString('song');
    const vc = member?.voice?.channel;

    if (!vc) return interaction.reply({
      embeds: [embed('#ff0000', '❌ Error', 'You must be in a voice channel first!')], ephemeral: true
    });

    await interaction.reply({ embeds: [embed('#ffff00', '🔍 Searching...', `Looking for: **${query}**`)] });

    try {
      let song;
      if (query.startsWith('http')) {
        song = { url: query, title: query, duration: 'Unknown', author: 'Unknown' };
      } else {
        const result = await searchYT(query);
        if (!result) return interaction.editReply({
          embeds: [embed('#ff0000', '❌ Not Found', 'No results found for that song!')]
        });
        song = {
          url: result.url,
          title: result.title,
          duration: result.duration?.timestamp || 'Live',
          author: result.author?.name || 'Unknown',
        };
      }

      const q = getQueue(guild.id);
      q.songs.push(song);

      if (!q.connection) {
        const connection = joinVoiceChannel({
          channelId: vc.id,
          guildId: guild.id,
          adapterCreator: guild.voiceAdapterCreator,
        });
        const player = createAudioPlayer();
        connection.subscribe(player);
        q.connection = connection;
        q.player = player;

        await interaction.editReply({
          embeds: [embed('#00ff99', '🎵 Starting Music!', `**${song.title}**\n⏱️ ${song.duration}`)]
        });
        playNext(guild.id, channel);
      } else {
        await interaction.editReply({
          embeds: [embed('#00aaff', '➕ Added to Queue', `**${song.title}**\n📋 Position: **#${q.songs.length}**`)]
        });
      }

    } catch (err) {
      console.error(err);
      await interaction.editReply({
        embeds: [embed('#ff0000', '❌ Error', `Failed to play song!\n\`${err.message}\``)]
      });
    }
  }

  else if (commandName === 'skip') {
    const q = queues.get(guild.id);
    if (!q?.player) return interaction.reply({
      embeds: [embed('#ff0000', '❌ Error', 'Nothing is playing!')], ephemeral: true
    });
    q.player.stop();
    interaction.reply({ embeds: [embed('#ffaa00', '⏭️ Skipped!', 'Playing next song in queue...')] });
  }

  else if (commandName === 'stop') {
    const q = queues.get(guild.id);
    if (!q?.connection) return interaction.reply({
      embeds: [embed('#ff0000', '❌ Error', 'Nothing is playing!')], ephemeral: true
    });
    q.songs = [];
    q.player?.stop();
    q.connection?.destroy();
    queues.delete(guild.id);
    interaction.reply({ embeds: [embed('#ff4444', '⏹️ Stopped', 'Music stopped and left the voice channel!')] });
  }

  else if (commandName === 'queue') {
    const q = queues.get(guild.id);
    if (!q?.songs?.length) return interaction.reply({
      embeds: [embed('#ff0000', '📋 Queue Empty', 'No songs in queue! Use `/music` to add songs.')], ephemeral: true
    });
    const list = q.songs.map((s, i) =>
      `${i === 0 ? '▶️ **NOW:**' : `**${i}.**`} ${s.title} *(${s.duration})*`
    ).join('\n');
    interaction.reply({ embeds: [embed('#00aaff', `📋 Queue — ${q.songs.length} song(s)`, list.slice(0, 4096))] });
  }

  else if (commandName === 'pause') {
    const q = queues.get(guild.id);
    if (!q?.player) return interaction.reply({
      embeds: [embed('#ff0000', '❌ Error', 'Nothing is playing!')], ephemeral: true
    });
    q.player.pause();
    interaction.reply({ embeds: [embed('#ffaa00', '⏸️ Paused', 'Music paused! Use `/resume` to continue.')] });
  }

  else if (commandName === 'resume') {
    const q = queues.get(guild.id);
    if (!q?.player) return interaction.reply({
      embeds: [embed('#ff0000', '❌ Error', 'Nothing is paused!')], ephemeral: true
    });
    q.player.unpause();
    interaction.reply({ embeds: [embed('#00ff99', '▶️ Resumed', 'Music is playing again!')] });
  }

  else if (commandName === 'nowplaying') {
    const q = queues.get(guild.id);
    if (!q?.songs?.[0]) return interaction.reply({
      embeds: [embed('#ff0000', '❌ Error', 'Nothing is playing right now!')], ephemeral: true
    });
    const s = q.songs[0];
    interaction.reply({
      embeds: [embed('#00ff99', '🎵 Now Playing',
        `**${s.title}**\n⏱️ Duration: ${s.duration}\n👤 ${s.author}\n🔗 [YouTube Link](${s.url})`)]
    });
  }

  // ─── 🛠️ UTILITY ─────────────────────────────────────────

  else if (commandName === 'help') {
    const helpEmbed = new EmbedBuilder()
      .setColor('#7289da')
      .setTitle('🤖 Bot Command List')
      .setDescription('Use `/command` to run any command!')
      .addFields(
        { name: '🎵 Music', value: '`/music` `/skip` `/stop` `/queue`\n`/pause` `/resume` `/nowplaying`' },
        { name: '🛠️ Utility', value: '`/help` `/ping` `/uptime` `/uid`\n`/avatar` `/serverinfo` `/userinfo`' },
        { name: '🎉 Fun', value: '`/joke` `/fact` `/8ball` `/coinflip` `/roll`' },
        { name: '⚙️ Admin', value: '`/kick` `/ban` `/clear`' },
      )
      .setFooter({ text: 'Made with ❤️ | discord.js v14' })
      .setTimestamp();
    interaction.reply({ embeds: [helpEmbed] });
  }

  else if (commandName === 'ping') {
    const sent = await interaction.reply({ content: '🏓 Pinging...', fetchReply: true });
    const latency = sent.createdTimestamp - interaction.createdTimestamp;
    interaction.editReply({
      embeds: [embed('#00ff99', '🏓 Pong!',
        `📡 **Bot Latency:** ${latency}ms\n💓 **WebSocket:** ${Math.round(client.ws.ping)}ms`)],
    });
  }

  else if (commandName === 'uptime') {
    const s = Math.floor(process.uptime());
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    interaction.reply({ embeds: [embed('#00aaff', '⏱️ Bot Uptime', `**${h}h ${m}m ${sec}s**`)] });
  }

  else if (commandName === 'uid') {
    interaction.reply({ embeds: [embed('#ffaa00', '🪪 Your User ID', `\`\`\`${user.id}\`\`\``)] });
  }

  else if (commandName === 'avatar') {
    const target = interaction.options.getUser('user') || user;
    interaction.reply({
      embeds: [new EmbedBuilder()
        .setColor('#00aaff')
        .setTitle(`🖼️ ${target.username}'s Avatar`)
        .setImage(target.displayAvatarURL({ size: 1024 }))
        .setTimestamp()],
    });
  }

  else if (commandName === 'serverinfo') {
    const g = guild;
    await g.members.fetch();
    interaction.reply({
      embeds: [new EmbedBuilder()
        .setColor('#7289da')
        .setTitle(`📊 ${g.name}`)
        .setThumbnail(g.iconURL({ size: 256 }))
        .addFields(
          { name: '👑 Owner', value: `<@${g.ownerId}>`, inline: true },
          { name: '👥 Members', value: `${g.memberCount}`, inline: true },
          { name: '💬 Channels', value: `${g.channels.cache.size}`, inline: true },
          { name: '🎭 Roles', value: `${g.roles.cache.size}`, inline: true },
          { name: '🆔 Server ID', value: g.id, inline: true },
          { name: '📅 Created', value: `<t:${Math.floor(g.createdTimestamp / 1000)}:R>`, inline: true },
        )
        .setTimestamp()],
    });
  }

  else if (commandName === 'userinfo') {
    const target = interaction.options.getUser('user') || user;
    const targetMember = guild.members.cache.get(target.id);
    interaction.reply({
      embeds: [new EmbedBuilder()
        .setColor('#00ff99')
        .setTitle(`👤 ${target.username}`)
        .setThumbnail(target.displayAvatarURL({ size: 256 }))
        .addFields(
          { name: '🪪 User ID', value: target.id, inline: true },
          { name: '🤖 Bot?', value: target.bot ? 'Yes' : 'No', inline: true },
          { name: '📅 Joined Discord', value: `<t:${Math.floor(target.createdTimestamp / 1000)}:R>`, inline: true },
          { name: '📅 Joined Server', value: targetMember ? `<t:${Math.floor(targetMember.joinedTimestamp / 1000)}:R>` : 'N/A', inline: true },
          { name: '🎭 Top Role', value: targetMember?.roles?.highest?.toString() || 'N/A', inline: true },
        )
        .setTimestamp()],
    });
  }

  // ─── 🎉 FUN ──────────────────────────────────────────────

  else if (commandName === 'joke') {
    const joke = jokes[Math.floor(Math.random() * jokes.length)];
    interaction.reply({ embeds: [embed('#ffaa00', '😂 Random Joke', joke)] });
  }

  else if (commandName === 'fact') {
    const fact = facts[Math.floor(Math.random() * facts.length)];
    interaction.reply({ embeds: [embed('#00aaff', '🤓 Fun Fact', fact)] });
  }

  else if (commandName === '8ball') {
    const question = interaction.options.getString('question');
    const answer = eightBall[Math.floor(Math.random() * eightBall.length)];
    interaction.reply({
      embeds: [new EmbedBuilder()
        .setColor('#7289da')
        .setTitle('🎱 Magic 8-Ball')
        .addFields(
          { name: '❓ Question', value: question },
          { name: '🎱 Answer', value: answer },
        )
        .setTimestamp()],
    });
  }

  else if (commandName === 'coinflip') {
    const result = Math.random() < 0.5 ? '🪙 **Heads!**' : '🪙 **Tails!**';
    interaction.reply({ embeds: [embed('#ffaa00', '🪙 Coin Flip', result)] });
  }

  else if (commandName === 'roll') {
    const sides = interaction.options.getInteger('sides') || 6;
    if (sides < 2) return interaction.reply({
      embeds: [embed('#ff0000', '❌ Error', 'Dice must have at least 2 sides!')], ephemeral: true
    });
    const result = Math.floor(Math.random() * sides) + 1;
    interaction.reply({
      embeds: [embed('#ff6699', '🎲 Dice Roll', `You rolled a **d${sides}** and got: **${result}** out of ${sides}`)]
    });
  }

  // ─── ⚙️ ADMIN ────────────────────────────────────────────

  else if (commandName === 'kick') {
    const target = interaction.options.getUser('user');
    const reason = interaction.options.getString('reason') || 'No reason provided';
    const targetMember = guild.members.cache.get(target.id);

    if (!targetMember) return interaction.reply({
      embeds: [embed('#ff0000', '❌ Error', 'User not found in this server!')], ephemeral: true
    });
    if (!targetMember.kickable) return interaction.reply({
      embeds: [embed('#ff0000', '❌ Error', "I can't kick this user! They may have a higher role.")], ephemeral: true
    });

    try {
      await targetMember.kick(reason);
      interaction.reply({
        embeds: [embed('#ffaa00', '👢 Member Kicked',
          `**${target.username}** has been kicked.\n📝 **Reason:** ${reason}`)]
      });
    } catch {
      interaction.reply({ embeds: [embed('#ff0000', '❌ Error', 'Failed to kick member!')] });
    }
  }

  else if (commandName === 'ban') {
    const target = interaction.options.getUser('user');
    const reason = interaction.options.getString('reason') || 'No reason provided';
    const targetMember = guild.members.cache.get(target.id);

    if (!targetMember) return interaction.reply({
      embeds: [embed('#ff0000', '❌ Error', 'User not found in this server!')], ephemeral: true
    });
    if (!targetMember.bannable) return interaction.reply({
      embeds: [embed('#ff0000', '❌ Error', "I can't ban this user! They may have a higher role.")], ephemeral: true
    });

    try {
      await targetMember.ban({ reason });
      interaction.reply({
        embeds: [embed('#ff0000', '🔨 Member Banned',
          `**${target.username}** has been banned.\n📝 **Reason:** ${reason}`)]
      });
    } catch {
      interaction.reply({ embeds: [embed('#ff0000', '❌ Error', 'Failed to ban member!')] });
    }
  }

  else if (commandName === 'clear') {
    const amount = interaction.options.getInteger('amount');
    if (amount < 1 || amount > 100) return interaction.reply({
      embeds: [embed('#ff0000', '❌ Error', 'Amount must be between 1 and 100!')], ephemeral: true
    });

    try {
      const deleted = await channel.bulkDelete(amount, true);
      const reply = await interaction.reply({
        embeds: [embed('#00ff99', '🧹 Messages Cleared', `Successfully deleted **${deleted.size}** messages!`)]
      });
      setTimeout(() => reply.delete().catch(() => {}), 3000);
    } catch {
      interaction.reply({
        embeds: [embed('#ff0000', '❌ Error', 'Failed! Messages older than 14 days cannot be bulk deleted.')]
      });
    }
  }
});

// ===========================
//           BOOT
// ===========================
client.once('ready', () => {
  console.log(`✅ Logged in as ${client.user.tag}`);
  console.log(`🌐 Serving ${client.guilds.cache.size} server(s)`);
  client.user.setActivity('/help | music 🎵', { type: 2 });
});

registerCommands().then(() => client.login(TOKEN));
