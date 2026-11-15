"""
Tokens (PNG portraits) for the converted BFRPG monsters, from the Dungeon Crawl Stone Soup tiles (CC0) in
public/assets/dcss_tiles/ (an asset pack still marked "temp" in public/assets/packs.json).

The converter (convert_bfrpg_monsters.py) sets each monster's `token` from these rules: the first rule whose
regex matches the monster key wins. A token is a path under public/assets/. A monster with no matching rule gets
no `token`, and the app shows the default token (src/rules/monsters.ts, DEFAULT_MONSTER_TOKEN).
To change a monster's token: edit a rule and rerun the converter. Picked by name (Claude, 2026-11-14).
"""
import os
import re

TILES = 'dcss_tiles/monster/'

# (regex on the monster key, tile path under public/assets/dcss_tiles/monster/, without .png)
RULES = [
 (r'^ant_', 'animals/giant_ant'), (r'^ape_', 'mutant_beast'), (r'^barkling', 'fungi_plants/treant'),
 (r'^basilisk', 'animals/basilisk'), (r'^giant_bat', 'vault/megabat'), (r'bat$', 'animals/bat'),
 (r'^bear_polar', 'animals/polar_bear'), (r'^bear_black', 'animals/black_bear_new'), (r'^bear_', 'animals/grizzly_bear'),
 (r'^bee_', 'animals/killer_bee'), (r'^beetle_giant_fire', 'animals/boring_beetle'), (r'^beetle_', 'animals/giant_beetle'),
 (r'^blink_dog', 'animals/jackal_new'), (r'^blood_rose', 'fungi_plants/thorn_lotus'), (r'^boar', 'animals/hog_new'),
 (r'^bugbear', 'hobgoblin_new'), (r'^caecilia', 'animals/worm_new'), (r'^(cattle|aurochs|bison)', 'animals/yak_new'),
 (r'^cave_locust', 'animals/giant_cockroach_new'), (r'^centaur', 'centaur'), (r'^centipede', 'animals/giant_centipede'),
 (r'^cheetah', 'animals/jackal_new'), (r'^chimera', 'mutant_beast'), (r'^cockatrice', 'animals/caustic_shrike'),
 (r'^crab', 'animals/fire_crab'), (r'^crocodile', 'animals/crocodile'), (r'deceiver', 'shapeshifter'),
 (r'deinonychus', 'animals/komodo_dragon'), (r'(pterodactyl|pteranodon)', 'demons/hellwing'),
 (r'(stegosaurus|triceratops)', 'animals/catoblepas'), (r'tyrannosaurus', 'dragons/wyvern_new'),
 (r'^djinni', 'nonliving/air_elemental_new'), (r'^efreeti', 'demons/efreet'), (r'^dog', 'animals/war_dog'),
 (r'^doppleganger', 'glowing_shapeshifter'), (r'^camel', 'animals/yak_new'), (r'^(donkey|mule|horse_|pony)', 'animals/yak_new'),
 (r'^dragon_turtle', 'animals/alligator_snapping_turtle_new'), (r'^dragon_cloud', 'dragons/storm_dragon_new'),
 (r'^dragon_desert', 'dragons/quicksilver_dragon_new'), (r'^dragon_forest', 'dragons/swamp_dragon_new'),
 (r'^dragon_ice', 'dragons/ice_dragon_new'), (r'^dragon_mountain', 'dragons/dragon'), (r'^dragon_plains', 'dragons/golden_dragon'),
 (r'^dragon_sea', 'dragons/steam_dragon'), (r'^dragon_swamp', 'dragons/shadow_dragon'),
 (r'^dryad', 'dryad'), (r'^eagle', 'raven'), (r'^elemental_air', 'nonliving/air_elemental_new'),
 (r'^elemental_cold', 'ice_beast'), (r'^elemental_earth', 'nonliving/earth_elemental'),
 (r'^elemental_fire', 'nonliving/fire_elemental_new'), (r'^elemental_lightning', 'nonliving/ball_lightning'),
 (r'^elemental_metal', 'nonliving/iron_elemental'), (r'^elemental_water', 'nonliving/water_elemental_new'),
 (r'^elemental_wood', 'fungi_plants/treant'), (r'^elephant', 'animals/elephant_new'), (r'^(falcon|hawk)', 'raven'),
 (r'piranha', 'aquatic/shark_new'), (r'^fish_', 'animals/big_fish'), (r'^fly_', 'animals/giant_blowfly'),
 (r'^frog', 'animals/giant_frog'), (r'^gargoyle', 'nonliving/gargoyle'), (r'^ghost', 'undead/ghost_new'),
 (r'^ghoul', 'undead/ghoul'), (r'^ghast', 'undead/necrophage_new'), (r'^giant_cyclops', 'cyclops_new'),
 (r'^giant_fire', 'fire_giant_new'), (r'^giant_frost', 'frost_giant_new'), (r'^giant_hill', 'hill_giant_new'),
 (r'^giant_stone', 'stone_giant_new'), (r'^giant_(storm|cloud)', 'titan_new'), (r'^giant_mountain', 'ettin_new'),
 (r'^gnoll', 'gnoll_new'), (r'^gnome', 'gnome'), (r'^goblin', 'goblin_new'), (r'^urgoblin', 'hobgoblin_new'),
 (r'^golem_bone', 'undead/skeletons/skeleton_humanoid_large_new'), (r'^golem_iron', 'nonliving/iron_golem'),
 (r'^golem_bronze', 'nonliving/guardian_golem'), (r'^golem_stone', 'nonliving/stone_golem'),
 (r'^golem_clay', 'nonliving/clay_golem'), (r'^golem_flesh', 'nonliving/flesh_golem'), (r'^golem_wood', 'nonliving/wood_golem'),
 (r'^golem_amber', 'nonliving/crystal_golem'), (r'^gorgon', 'animals/death_yak_new'), (r'^griffon', 'griffon'),
 (r'^hippogriff', 'hippogriff_new'), (r'^(deer|antelope|elk|moose)$', 'animals/yak_new'),
 (r'^hangman_tree', 'fungi_plants/thorn_hunter'), (r'^harpy', 'harpy'), (r'^hellhound', 'animals/hell_hound_new'),
 (r'^hobgoblin', 'hobgoblin_new'), (r'^hydra_5', 'dragons/hydra_5_new'), (r'^hydra_', 'unique/lernaean_hydra'),
 (r'^(hyena|hyenodon)', 'animals/jackal_new'), (r'^insect_swarm', 'animals/giant_mosquito'),
 (r'^invisible_stalker', 'nonliving/insubstantial_wisp'), (r'^ironbane', 'demons/rust_devil'),
 (r'^(jaguar|leopard|lion|mountain_lion|tiger|sabre_tooth)', 'animals/jackal_new'),
 (r'^jelly_black', 'amorphous/death_ooze_new'), (r'^jelly_glass', 'amorphous/azure_jelly_new'),
 (r'^jelly_gray', 'amorphous/ooze_new'), (r'^jelly_green', 'amorphous/acid_blob'), (r'^jelly_ochre', 'brown_ooze'),
 (r'^kobold', 'kobold_new'), (r'^leech', 'animals/giant_leech_new'),
 (r'^living_statue_crystal', 'nonliving/crystal_guardian'), (r'^living_statue_iron', 'statues/silver_statue'),
 (r'^living_statue', 'statues/statue_base_new'), (r'^lizard_giant_gecko', 'animals/giant_gecko'),
 (r'^lizard_giant_horned', 'animals/iguana'), (r'^lizard_monitor', 'animals/komodo_dragon'), (r'^lizard_giant', 'animals/giant_lizard'),
 (r'^lizard_man', 'naga_warrior'), (r'werebear', 'animals/grizzly_bear'), (r'wereboar', 'animals/hell_hog_new'),
 (r'wererat', 'animals/grey_rat'), (r'weretiger', 'animals/jackal_new'), (r'werewolf', 'animals/warg'),
 (r'^(mammoth|mastodon)', 'animals/elephant_dire_new'), (r'^manticore', 'manticore'), (r'^medusa', 'unique/lamia'),
 (r'^mermaid', 'mermaid'), (r'^minotaur', 'minotaur'), (r'^mummy', 'undead/mummy'), (r'^nixie', 'water_nymph'),
 (r'^octopus', 'aquatic/kraken_head_new'), (r'^ogre', 'ogre_new'), (r'^orc', 'orc_warrior_new'),
 (r'^(ostrich|emu)', 'animals/caustic_shrike'), (r'^(owl|parrot)', 'raven'), (r'^owlbear', 'animals/grizzly_bear'),
 (r'^pegasus', 'holy/shedu_new'), (r'^(pixie|sprite)', 'spriggan/spriggan_air_mage'), (r'^purple_worm', 'animals/rock_worm'),
 (r'^rat', 'animals/grey_rat'), (r'^rhagodessa', 'animals/giant_mite'), (r'^rhinoceros', 'animals/death_yak_new'),
 (r'^roc', 'raven'), (r'^rock_baboon', 'mutant_beast'), (r'^rot_grub', 'animals/worm_new'),
 (r'^rust_monster', 'demons/rust_devil'), (r'^salamander_flame', 'salamander'), (r'^salamander_frost', 'ice_beast'),
 (r'^salamander_', 'salamander_stormcaller'), (r'^scorpion', 'animals/giant_scorpion'), (r'^sea_serpent', 'aquatic/electric_eel'),
 (r'^shadow', 'undead/shadow_new'), (r'^shark', 'aquatic/shark_new'), (r'^shrew', 'animals/quokka_new'),
 (r'^shrieker', 'fungi_plants/wandering_mushroom_new'), (r'^skeleton', 'undead/skeletons/skeleton_humanoid_small_new'),
 (r'^snake_python', 'animals/anaconda_new'), (r'^snake_sea', 'animals/sea_snake_new'),
 (r'^snake_spitting_cobra', 'animals/black_mamba_new'), (r'^snake_', 'animals/viper'), (r'^spectre', 'undead/silent_spectre'),
 (r'^spider_giant_black_widow', 'animals/redback_new'), (r'^spider_giant_crab', 'animals/jumping_spider_new'),
 (r'^spider_', 'animals/wolf_spider_new'), (r'^squid', 'aquatic/kraken_head_new'), (r'^stirge', 'animals/giant_mosquito'),
 (r'^strangle_vine', 'fungi_plants/briar_patch'), (r'^tentacle_worm', 'animals/brain_worm_new'), (r'^titanothere', 'animals/death_yak_new'),
 (r'^treant', 'fungi_plants/treant'), (r'^trollwife', 'deep_troll_shaman'), (r'^trollkin', 'deep_troll'), (r'^troll', 'troll'),
 (r'^turtle', 'animals/snapping_turtle_new'), (r'^(unicorn|alicorn)', 'holy/shedu_new'), (r'^vampire', 'undead/vampire_new'),
 (r'^water_termite', 'animals/giant_cockroach_new'), (r'^weasel', 'animals/quokka_new'), (r'^whale', 'animals/big_fish'),
 (r'^wight', 'undead/wight_new'), (r'^wolf_dire', 'animals/warg'), (r'^wolf', 'animals/wolf'), (r'^wraith', 'undead/wraith'),
 (r'^wyvern', 'dragons/wyvern_new'), (r'^yellow_mold', 'fungi_plants/giant_spore'), (r'^zombraire', 'undead/zombies/zombie_hound'),
 (r'^skeletaire', 'undead/skeletons/skeleton_quadruped_small'), (r'^zombie', 'undead/zombies/zombie_small'),
]

_PUBLIC_ASSETS = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'assets')


def token_for(key):
    """The token path under public/assets/ for a monster key, or None. Raises if a rule names a missing file."""
    for pattern, tile in RULES:
        if re.search(pattern, key):
            path = TILES + tile + '.png'
            if not os.path.isfile(os.path.join(_PUBLIC_ASSETS, path)):
                raise FileNotFoundError(f'token for {key}: {path} does not exist')
            return path
    return None
