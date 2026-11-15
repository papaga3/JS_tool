"""
Icons for the converted BFRPG monsters (game-icons.net, CC BY 3.0; credits in public/icons/monsters/CREDITS.md).

The converter (convert_bfrpg_monsters.py) sets each monster's `icon` from these rules: the first rule whose regex
matches the monster key wins. Icons are stored once per icon, named after the game-icons icon
(public/icons/monsters/<icon name>.svg), since many monsters share one (all hydras, all purple worms…).
To change a monster's icon: edit a rule, copy the new SVG into public/icons/monsters/ (plus a CREDITS row),
and rerun the converter. Picked from rendered contact sheets (Claude, 2026-11-14).
"""
import re

# (regex on the monster key, "author/icon-name" on game-icons.net)
RULES = [
 (r'^ant_', 'delapouite/ant'), (r'^ape_', 'delapouite/gorilla'), (r'^barkling', 'cathelineau/tree-face'),
 (r'^basilisk', 'delapouite/spiked-dragon-head'), (r'bat$', 'delapouite/bat'), (r'^bear_polar', 'sparker/bear-face'), (r'^bear_', 'delapouite/bear-head'),
 (r'^bee_', 'lorc/bee'), (r'^beetle_', 'lorc/beetle-shell'), (r'^blink_dog', 'delapouite/jumping-dog'),
 (r'^blood_rose', 'lorc/rose'), (r'^boar', 'caro-asercion/boar'), (r'^bugbear', 'delapouite/brute'),
 (r'^caecilia', 'cathelineau/earth-worm'), (r'^(cattle|aurochs)', 'lorc/bull'), (r'^bison', 'delapouite/bison'),
 (r'^cave_locust', 'lorc/insect-jaws'), (r'^centaur', 'delapouite/centaur'), (r'^centipede', 'lorc/centipede'),
 (r'^cheetah', 'lorc/cat'), (r'^chimera', 'lorc/dragon-breath'), (r'^cockatrice', 'delapouite/rooster'), (r'^crab', 'lorc/crab'),
 (r'^crocodile', 'lorc/croc-jaws'), (r'deceiver', 'lorc/hollow-cat'),
 (r'deinonychus', 'lorc/dinosaur-rex'), (r'(pterodactyl|pteranodon)', 'delapouite/pterodactylus'),
 (r'stegosaurus', 'delapouite/stegosaurus-scales'), (r'triceratops', 'delapouite/triceratops-head'), (r'tyrannosaurus', 'lorc/dinosaur-rex'),
 (r'^(djinni|efreeti)', 'delapouite/djinn'), (r'^dog', 'delapouite/sitting-dog'), (r'^doppleganger', 'lorc/double-face-mask'),
 (r'^camel', 'delapouite/camel'), (r'^(donkey|mule)', 'skoll/donkey'), (r'^horse_war', 'skoll/mounted-knight'), (r'^(horse_|pony)', 'delapouite/horse-head'),
 (r'^dragon_turtle', 'lorc/turtle'), (r'^dragon_sea', 'lorc/sea-dragon'), (r'^dragon_', 'lorc/dragon-head'),
 (r'^dryad', 'caro-asercion/willow-tree'), (r'^eagle', 'delapouite/eagle-head'),
 (r'^elemental_air', 'lorc/tornado'), (r'^elemental_cold', 'delapouite/ice-golem'), (r'^elemental_earth', 'delapouite/rock-golem'),
 (r'^elemental_fire', 'lorc/fire-silhouette'), (r'^elemental_lightning', 'lorc/lightning-storm'), (r'^elemental_metal', 'delapouite/metal-golem-head'),
 (r'^elemental_water', 'lorc/water-splash'), (r'^elemental_wood', 'lorc/evil-tree'),
 (r'^elephant', 'delapouite/elephant-head'), (r'^(falcon|hawk)', 'lorc/hawk-emblem'),
 (r'piranha', 'delapouite/piranha'), (r'^fish_', 'delapouite/fish-monster'), (r'^fly_', 'delapouite/fly'), (r'^frog', 'lorc/frog'),
 (r'^gargoyle', 'delapouite/gargoyle'), (r'^ghost', 'lorc/ghost'), (r'^(ghoul|ghast)', 'lorc/goo-skull'),
 (r'^giant_cyclops', 'lorc/cyclops'), (r'^giant_', 'delapouite/giant'), (r'^gnoll', 'caro-asercion/hyena-head'), (r'^gnome', 'delapouite/dwarf-face'),
 (r'^(goblin|urgoblin)', 'delapouite/goblin-head'), (r'^golem_bone', 'skoll/skeleton'), (r'^golem_(iron|bronze)', 'delapouite/metal-golem-head'),
 (r'^golem_(stone|clay)', 'delapouite/rock-golem'), (r'^golem_', 'delapouite/golem-head'), (r'^gorgon', 'lorc/bull-horns'),
 (r'^(griffon|hippogriff)', 'delapouite/griffin-symbol'), (r'^(deer|antelope|elk)$', 'caro-asercion/deer-head'), (r'^moose', 'lorc/stag-head'),
 (r'^hangman_tree', 'lorc/evil-tree'), (r'^harpy', 'lorc/harpy'), (r'^hellhound', 'lorc/hound'), (r'^hobgoblin', 'delapouite/orc-head'),
 (r'^hydra', 'lorc/hydra'), (r'^(hyena|hyenodon)', 'caro-asercion/hyena-head'), (r'^insect_swarm', 'lorc/wasp-sting'),
 (r'^invisible_stalker', 'delapouite/invisible'), (r'^ironbane', 'lorc/beetle-shell'), (r'^(jaguar|leopard)', 'lorc/cat'),
 (r'^jelly_glass', 'delapouite/jelly'), (r'^jelly_', 'lorc/dripping-goo'), (r'^kobold', 'delapouite/goblin-head'), (r'^leech', 'lorc/leeching-worm'),
 (r'^(lion|mountain_lion)', 'lorc/lion'), (r'^living_statue', 'delapouite/stone-bust'), (r'^lizard_man', 'lorc/lizardman'),
 (r'^lizard_giant_gecko', 'lorc/gecko'), (r'^lizard_', 'lorc/gecko'),
 (r'werebear', 'sparker/bear-face'), (r'wereboar', 'caro-asercion/boar'), (r'wererat', 'delapouite/rat'), (r'weretiger', 'delapouite/tiger-head'),
 (r'werewolf', 'lorc/werewolf'), (r'^(mammoth|mastodon)', 'delapouite/mammoth'), (r'^manticore', 'lorc/lion'),
 (r'^medusa', 'cathelineau/medusa-head'), (r'^mermaid', 'delapouite/mermaid'), (r'^minotaur', 'lorc/minotaur'), (r'^mummy', 'delapouite/mummy-head'),
 (r'^(nixie|pixie|sprite)', 'lorc/fairy'), (r'^octopus', 'lorc/octopus'), (r'^ogre', 'delapouite/ogre'), (r'^orc', 'delapouite/orc-head'),
 (r'^(ostrich|emu)', 'delapouite/ostrich'), (r'^owl', 'lorc/owl'), (r'^parrot', 'lorc/parrot-head'),
 (r'^(pegasus|alicorn)', 'skoll/pegasus'), (r'^purple_worm', 'cathelineau/earth-worm'), (r'^rat', 'delapouite/rat'),
 (r'^rhagodessa', 'carl-olsen/spider-alt'), (r'^(rhinoceros|titanothere)', 'delapouite/rhinoceros-horn'), (r'^roc', 'lorc/vulture'),
 (r'^rock_baboon', 'lorc/monkey'), (r'^rot_grub', 'lorc/maggot'), (r'^rust_monster', 'lorc/insect-jaws'),
 (r'^sabre_tooth', 'delapouite/saber-toothed-cat-head'), (r'^salamander', 'lorc/salamander'), (r'^scorpion', 'lorc/scorpion'),
 (r'^sea_serpent', 'lorc/sea-serpent'), (r'^shadow', 'lorc/shadow-follower'), (r'^shark_', 'lorc/shark-jaws'), (r'^shrew', 'lorc/mouse'),
 (r'^shrieker', 'lorc/mushroom-gills'), (r'^(skeleton|skeletaire)', 'skoll/skeleton'), (r'cobra', 'delapouite/cobra'), (r'^snake_', 'lorc/snake'),
 (r'^spectre', 'lorc/spectre'), (r'^spider_', 'carl-olsen/spider-face'), (r'^squid', 'delapouite/giant-squid'), (r'^stirge', 'delapouite/amber-mosquito'),
 (r'^strangle_vine', 'lorc/vine-whip'), (r'^tentacle_worm', 'lorc/tentacle-strike'), (r'^tiger', 'delapouite/tiger-head'),
 (r'^treant', 'cathelineau/tree-face'), (r'^troll', 'skoll/troll'), (r'^turtle', 'lorc/turtle'), (r'^unicorn', 'delapouite/unicorn'),
 (r'^vampire', 'delapouite/vampire-dracula'), (r'^water_termite', 'lorc/insect-jaws'), (r'^weasel', 'lorc/mouse'),
 (r'^whale_sperm', 'delapouite/sperm-whale'), (r'^whale_', 'delapouite/whale-tail'), (r'^wight', 'lorc/haunting'),
 (r'^wolf', 'lorc/wolf-head'), (r'^wraith', 'delapouite/floating-ghost'), (r'^wyvern', 'lorc/wyvern'), (r'^yellow_mold', 'delapouite/mushrooms-cluster'),
 (r'^(zombie|zombraire)', 'delapouite/shambling-zombie'),
]



def icon_source(key):
    """The game-icons "author/name" for a monster key, or None."""
    for rx, icon in RULES:
        if re.search(rx, key):
            return icon
    return None


def icon_for(key):
    """The monster's `icon` value: the icon file name (without .svg), or None."""
    source = icon_source(key)
    return source.split('/')[1] if source else None
