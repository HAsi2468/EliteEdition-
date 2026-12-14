import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Search, X, Clock, Smile, ThumbsUp, Heart, Briefcase, AlertCircle, Coffee, Compass,
  Sparkles, Film, Layers, CheckCircle2, Send, ExternalLink, Link2, Image as ImageIcon,
  Plus, Trash2, Loader2, Upload, Star, Wand2
} from 'lucide-react';
import { STICKER_PACKS, STICKERS, loadCustomStickers, saveCustomSticker, deleteCustomSticker } from './chat/stickersData';
import { GIF_CATEGORIES, CURATED_GIFS } from './chat/gifsData';

const EMOJI_CATEGORIES = [
  {
    id: 'recent',
    name: 'Frequently Used',
    icon: Clock,
    emojis: [] // dynamically populated from localStorage / defaults
  },
  {
    id: 'smileys',
    name: 'Smileys & Emotion',
    icon: Smile,
    emojis: [
      { char: '😀', name: 'Grinning Face', tags: ['smile', 'happy', 'grin'] },
      { char: '😃', name: 'Smiling Face with Big Eyes', tags: ['happy', 'joy', 'smile'] },
      { char: '😄', name: 'Smiling Face with Smiling Eyes', tags: ['happy', 'laugh', 'pleased'] },
      { char: '😁', name: 'Beaming Face with Smiling Eyes', tags: ['grin', 'smile', 'cheerful'] },
      { char: '😆', name: 'Grinning Squinting Face', tags: ['laugh', 'happy', 'haha'] },
      { char: '😅', name: 'Grinning Face with Sweat', tags: ['hot', 'phew', 'relief', 'nervous'] },
      { char: '🤣', name: 'Rolling on the Floor Laughing', tags: ['rofl', 'lol', 'laughing'] },
      { char: '😂', name: 'Face with Tears of Joy', tags: ['crying', 'laugh', 'lol', 'tears'] },
      { char: '🙂', name: 'Slightly Smiling Face', tags: ['smile', 'polite', 'calm'] },
      { char: '🙃', name: 'Upside-Down Face', tags: ['silly', 'sarcasm', 'irony'] },
      { char: '😉', name: 'Winking Face', tags: ['wink', 'flirt', 'joke'] },
      { char: '😊', name: 'Smiling Face with Smiling Eyes', tags: ['blush', 'proud', 'warm'] },
      { char: '😇', name: 'Smiling Face with Halo', tags: ['angel', 'innocent', 'good'] },
      { char: '🥰', name: 'Smiling Face with Hearts', tags: ['love', 'adore', 'sweet'] },
      { char: '😍', name: 'Heart Eyes', tags: ['love', 'crush', 'gorgeous'] },
      { char: '🤩', name: 'Star-Struck', tags: ['star', 'wow', 'excited', 'amazed'] },
      { char: '😘', name: 'Face Blowing a Kiss', tags: ['kiss', 'love', 'affection'] },
      { char: '😗', name: 'Kissing Face', tags: ['kiss', 'whistle'] },
      { char: '😚', name: 'Kissing Face with Closed Eyes', tags: ['kiss', 'sweet', 'gentle'] },
      { char: '😙', name: 'Kissing Face with Smiling Eyes', tags: ['kiss', 'smile'] },
      { char: '😋', name: 'Face Savoring Food', tags: ['delicious', 'yummy', 'tasty'] },
      { char: '😛', name: 'Face with Tongue', tags: ['playful', 'silly', 'tease'] },
      { char: '😜', name: 'Winking Face with Tongue', tags: ['crazy', 'wink', 'party'] },
      { char: '🤪', name: 'Zany Face', tags: ['crazy', 'wild', 'goofy'] },
      { char: '😝', name: 'Squinting Face with Tongue', tags: ['playful', 'prank'] },
      { char: '🤑', name: 'Money-Mouth Face', tags: ['money', 'rich', 'cash', 'dollar'] },
      { char: '🤗', name: 'Smiling Face with Open Hands', tags: ['hug', 'welcome', 'embrace'] },
      { char: '🤭', name: 'Face with Hand Over Mouth', tags: ['oops', 'giggle', 'secret'] },
      { char: '🤫', name: 'Shushing Face', tags: ['quiet', 'shh', 'secret', 'silence'] },
      { char: '🤔', name: 'Thinking Face', tags: ['think', 'ponder', 'wonder', 'hmm'] },
      { char: '🤐', name: 'Zipper-Mouth Face', tags: ['silent', 'zip', 'secret'] },
      { char: '🤨', name: 'Face with Raised Eyebrow', tags: ['skeptical', 'doubt', 'suspicious'] },
      { char: '😐', name: 'Neutral Face', tags: ['neutral', 'blank', 'meh'] },
      { char: '😑', name: 'Expressionless Face', tags: ['deadpan', 'unimpressed'] },
      { char: '😶', name: 'Face Without Mouth', tags: ['speechless', 'silent'] },
      { char: '😏', name: 'Smirking Face', tags: ['smirk', 'sly', 'flirt'] },
      { char: '😒', name: 'Unamused Face', tags: ['bored', 'annoyed', 'grumpy'] },
      { char: '🙄', name: 'Face with Rolling Eyes', tags: ['eye roll', 'whatever', 'annoyed'] },
      { char: '😬', name: 'Grimacing Face', tags: ['awkward', 'nervous', 'yikes'] },
      { char: '🤥', name: 'Lying Face', tags: ['liar', 'pinocchio'] },
      { char: '😌', name: 'Relieved Face', tags: ['calm', 'peaceful', 'relax'] },
      { char: '😔', name: 'Pensive Face', tags: ['sad', 'thoughtful', 'regret'] },
      { char: '😪', name: 'Sleepy Face', tags: ['tired', 'sleep', 'snooze'] },
      { char: '🤤', name: 'Drooling Face', tags: ['drool', 'craving'] },
      { char: '😴', name: 'Sleeping Face', tags: ['sleep', 'zzz', 'night'] },
      { char: '😷', name: 'Face with Medical Mask', tags: ['mask', 'sick', 'virus'] },
      { char: '🤒', name: 'Face with Thermometer', tags: ['fever', 'ill', 'sick'] },
      { char: '🤕', name: 'Face with Head-Bandage', tags: ['hurt', 'injury', 'ouch'] },
      { char: '🤢', name: 'Nauseated Face', tags: ['gross', 'disgust', 'sick'] },
      { char: '🤮', name: 'Face Vomiting', tags: ['throw up', 'gross', 'barf'] },
      { char: '🤧', name: 'Sneezing Face', tags: ['sneeze', 'cold', 'flu'] },
      { char: '🥵', name: 'Hot Face', tags: ['heat', 'sweat', 'summer', 'spicy'] },
      { char: '🥶', name: 'Cold Face', tags: ['freezing', 'ice', 'winter'] },
      { char: '🥴', name: 'Woozy Face', tags: ['dizzy', 'drunk', 'tired'] },
      { char: '😵', name: 'Face with Crossed-Out Eyes', tags: ['dizzy', 'knocked out'] },
      { char: '🤯', name: 'Exploding Head', tags: ['mind blown', 'shock', 'wow'] },
      { char: '🤠', name: 'Cowboy Hat Face', tags: ['cowboy', 'country', 'sheriff'] },
      { char: '🥳', name: 'Partying Face', tags: ['celebrate', 'birthday', 'party', 'cheers'] },
      { char: '😎', name: 'Smiling Face with Sunglasses', tags: ['cool', 'boss', 'summer'] },
      { char: '🤓', name: 'Nerd Face', tags: ['geek', 'glasses', 'study', 'smart'] },
      { char: '🧐', name: 'Face with Monocle', tags: ['curious', 'examine', 'inspect'] },
      { char: '😕', name: 'Confused Face', tags: ['confused', 'puzzled'] },
      { char: '😟', name: 'Worried Face', tags: ['nervous', 'anxious'] },
      { char: '🙁', name: 'Slightly Frowning Face', tags: ['sad', 'unhappy'] },
      { char: '😮', name: 'Face with Open Mouth', tags: ['surprise', 'wow', 'gasp'] },
      { char: '😯', name: 'Hushed Face', tags: ['surprise', 'quiet'] },
      { char: '😲', name: 'Astonished Face', tags: ['shocked', 'speechless'] },
      { char: '😳', name: 'Flushed Face', tags: ['embarrassed', 'blush', 'shock'] },
      { char: '🥺', name: 'Pleading Face', tags: ['begging', 'cute', 'please', 'puppy eyes'] },
      { char: '😦', name: 'Frowning Face with Open Mouth', tags: ['scared', 'gasp'] },
      { char: '😧', name: 'Anguished Face', tags: ['stunned', 'shocked'] },
      { char: '😨', name: 'Fearful Face', tags: ['scared', 'fear', 'terrified'] },
      { char: '😰', name: 'Anxious Face with Sweat', tags: ['nervous', 'sweat', 'worry'] },
      { char: '😥', name: 'Sad but Relieved Face', tags: ['phew', 'relief', 'almost'] },
      { char: '😢', name: 'Crying Face', tags: ['tear', 'sad', 'heartbroken'] },
      { char: '😭', name: 'Loudly Crying Face', tags: ['sob', 'cry', 'sad', 'bawling'] },
      { char: '😱', name: 'Face Screaming in Fear', tags: ['horror', 'munch', 'scream'] },
      { char: '😖', name: 'Confounded Face', tags: ['frustrated', 'struggling'] },
      { char: '😣', name: 'Persevering Face', tags: ['trying', 'pain', 'endure'] },
      { char: '😞', name: 'Disappointed Face', tags: ['sad', 'down', 'depressed'] },
      { char: '😓', name: 'Downcast Face with Sweat', tags: ['stress', 'exhausted'] },
      { char: '😩', name: 'Weary Face', tags: ['tired', 'frustrated'] },
      { char: '😫', name: 'Tired Face', tags: ['exhausted', 'done'] },
      { char: '🥱', name: 'Yawning Face', tags: ['yawn', 'sleepy', 'bored'] },
      { char: '😤', name: 'Face with Steam From Nose', tags: ['triumph', 'proud', 'furious'] },
      { char: '😡', name: 'Enraged Face', tags: ['angry', 'mad', 'rage'] },
      { char: '😠', name: 'Angry Face', tags: ['mad', 'grumpy'] },
      { char: '🤬', name: 'Face with Symbols on Mouth', tags: ['curse', 'swearing', 'angry'] },
      { char: '💀', name: 'Skull', tags: ['dead', 'dying of laughter', 'skeleton'] },
      { char: '☠️', name: 'Skull and Crossbones', tags: ['danger', 'poison', 'toxic'] },
      { char: '💩', name: 'Pile of Poo', tags: ['poop', 'funny', 'crap'] },
      { char: '🤡', name: 'Clown Face', tags: ['circus', 'fool', 'joke'] },
      { char: '👻', name: 'Ghost', tags: ['halloween', 'spooky', 'boo'] },
      { char: '👽', name: 'Alien', tags: ['ufo', 'extraterrestrial', 'sci-fi'] },
      { char: '🤖', name: 'Robot', tags: ['bot', 'ai', 'automation'] },
      { char: '🎃', name: 'Jack-o-Lantern', tags: ['halloween', 'pumpkin'] }
    ]
  },
  {
    id: 'people',
    name: 'People & Gestures',
    icon: ThumbsUp,
    emojis: [
      { char: '👍', name: 'Thumbs Up', tags: ['like', 'yes', 'agree', 'approve', 'ok'] },
      { char: '👎', name: 'Thumbs Down', tags: ['dislike', 'no', 'disagree'] },
      { char: '👊', name: 'Oncoming Fist', tags: ['punch', 'fist bump'] },
      { char: '✊', name: 'Raised Fist', tags: ['power', 'solidarity'] },
      { char: '🤛', name: 'Left-Facing Fist', tags: ['fist bump'] },
      { char: '🤜', name: 'Right-Facing Fist', tags: ['fist bump'] },
      { char: '👏', name: 'Clapping Hands', tags: ['applause', 'bravo', 'congrats'] },
      { char: '🙌', name: 'Raising Hands', tags: ['celebrate', 'praise', 'hooray'] },
      { char: '👐', name: 'Open Hands', tags: ['open', 'hug'] },
      { char: '🤲', name: 'Palms Up Together', tags: ['prayer', 'dua', 'request'] },
      { char: '🤝', name: 'Handshake', tags: ['deal', 'agreement', 'partner', 'welcome'] },
      { char: '🙏', name: 'Folded Hands', tags: ['please', 'thank you', 'namaste', 'prayer', 'hope'] },
      { char: '✍️', name: 'Writing Hand', tags: ['write', 'note', 'document'] },
      { char: '💅', name: 'Nail Polish', tags: ['carefree', 'beauty', 'slay'] },
      { char: '🤳', name: 'Selfie', tags: ['camera', 'photo'] },
      { char: '💪', name: 'Flexed Biceps', tags: ['strong', 'muscle', 'power', 'gym'] },
      { char: '🦾', name: 'Mechanical Arm', tags: ['prosthetic', 'bionic', 'tech'] },
      { char: '🦵', name: 'Leg', tags: ['kick', 'limb'] },
      { char: '🦶', name: 'Foot', tags: ['step', 'walk'] },
      { char: '👂', name: 'Ear', tags: ['listen', 'hear'] },
      { char: '👃', name: 'Nose', tags: ['smell', 'scent'] },
      { char: '🧠', name: 'Brain', tags: ['smart', 'mind', 'intellect'] },
      { char: '🫀', name: 'Anatomical Heart', tags: ['cardiology', 'pulse'] },
      { char: '🫁', name: 'Lungs', tags: ['breath', 'air'] },
      { char: '🦷', name: 'Tooth', tags: ['dentist', 'smile'] },
      { char: '🦴', name: 'Bone', tags: ['skeleton'] },
      { char: '👀', name: 'Eyes', tags: ['look', 'see', 'watch', 'curious'] },
      { char: '👁️', name: 'Eye', tags: ['vision', 'inspect'] },
      { char: '👅', name: 'Tongue', tags: ['taste'] },
      { char: '👄', name: 'Mouth', tags: ['lips', 'talk'] },
      { char: '👋', name: 'Waving Hand', tags: ['hello', 'bye', 'wave', 'hi'] },
      { char: '🤚', name: 'Raised Back of Hand', tags: ['stop', 'high five'] },
      { char: '🖐️', name: 'Hand with Fingers Splayed', tags: ['five', 'hand'] },
      { char: '✋', name: 'Raised Hand', tags: ['stop', 'high five', 'pause'] },
      { char: '🖖', name: 'Vulcan Salute', tags: ['spock', 'peace', 'star trek'] },
      { char: '👌', name: 'OK Hand', tags: ['perfect', 'good', 'fine'] },
      { char: '🤌', name: 'Pinched Fingers', tags: ['italian', 'chef kiss', 'what'] },
      { char: '🤏', name: 'Pinching Hand', tags: ['little', 'tiny', 'small'] },
      { char: '✌️', name: 'Victory Hand', tags: ['peace', 'two', 'v'] },
      { char: '🤞', name: 'Crossed Fingers', tags: ['luck', 'hope', 'promise'] },
      { char: '🤟', name: 'Love-You Gesture', tags: ['love', 'ily'] },
      { char: '🤘', name: 'Sign of the Horns', tags: ['rock on', 'metal'] },
      { char: '🤙', name: 'Call Me Hand', tags: ['call', 'shaka', 'cool'] },
      { char: '👈', name: 'Backhand Index Pointing Left', tags: ['point', 'left', 'direction'] },
      { char: '👉', name: 'Backhand Index Pointing Right', tags: ['point', 'right', 'here'] },
      { char: '👆', name: 'Backhand Index Pointing Up', tags: ['point', 'up', 'above'] },
      { char: '🖕', name: 'Middle Finger', tags: ['rude'] },
      { char: '👇', name: 'Backhand Index Pointing Down', tags: ['point', 'down', 'below'] },
      { char: '☝️', name: 'Index Pointing Up', tags: ['one', 'important', 'listen'] },
      { char: '🙋‍♂️', name: 'Man Raising Hand', tags: ['question', 'volunteer', 'present'] },
      { char: '🙋‍♀️', name: 'Woman Raising Hand', tags: ['question', 'volunteer'] },
      { char: '🙇‍♂️', name: 'Man Bowing', tags: ['apology', 'sorry', 'respect'] },
      { char: '🤷‍♂️', name: 'Man Shrugging', tags: ['shrug', 'idk', 'who knows'] },
      { char: '🤷‍♀️', name: 'Woman Shrugging', tags: ['shrug', 'idk'] },
      { char: '🤦‍♂️', name: 'Man Facepalming', tags: ['facepalm', 'disbelief', 'smh'] },
      { char: '🤦‍♀️', name: 'Woman Facepalming', tags: ['facepalm', 'smh'] },
      { char: '🧑‍💻', name: 'Technologist / Developer', tags: ['coder', 'developer', 'programmer', 'laptop'] },
      { char: '👨‍💼', name: 'Office Worker / Manager', tags: ['business', 'suit', 'boss'] },
      { char: '👩‍💼', name: 'Businesswoman', tags: ['business', 'suit', 'executive'] },
      { char: '🧑‍🔧', name: 'Mechanic / Technician', tags: ['repair', 'tool', 'service'] },
      { char: '👷‍♂️', name: 'Construction Worker', tags: ['builder', 'helmet', 'production'] },
      { char: '🕵️‍♂️', name: 'Detective', tags: ['investigate', 'spy', 'search'] },
      { char: '👮‍♂️', name: 'Police Officer', tags: ['security', 'cop', 'law'] },
      { char: '🏃‍♂️', name: 'Man Running', tags: ['fast', 'rush', 'hurry', 'sprint'] },
      { char: '🚶‍♂️', name: 'Man Walking', tags: ['walk', 'stroll'] }
    ]
  },
  {
    id: 'love',
    name: 'Hearts & Love',
    icon: Heart,
    emojis: [
      { char: '❤️', name: 'Red Heart', tags: ['love', 'like', 'heart', 'romance'] },
      { char: '🧡', name: 'Orange Heart', tags: ['warm', 'orange'] },
      { char: '💛', name: 'Yellow Heart', tags: ['friendship', 'yellow'] },
      { char: '💚', name: 'Green Heart', tags: ['nature', 'green', 'growth'] },
      { char: '💙', name: 'Blue Heart', tags: ['trust', 'blue', 'loyalty'] },
      { char: '💜', name: 'Purple Heart', tags: ['honor', 'purple', 'royal'] },
      { char: '🖤', name: 'Black Heart', tags: ['dark', 'goth', 'black'] },
      { char: '🤍', name: 'White Heart', tags: ['pure', 'white', 'peace'] },
      { char: '🤎', name: 'Brown Heart', tags: ['earth', 'brown'] },
      { char: '💔', name: 'Broken Heart', tags: ['heartbreak', 'sad', 'breakup'] },
      { char: '❤️‍🔥', name: 'Heart on Fire', tags: ['passion', 'burning love', 'intense'] },
      { char: '❤️‍🩹', name: 'Mending Heart', tags: ['healing', 'recovery'] },
      { char: '❣️', name: 'Heart Exclamation', tags: ['love', 'point'] },
      { char: '💕', name: 'Two Hearts', tags: ['love', 'sweet'] },
      { char: '💞', name: 'Revolving Hearts', tags: ['in love'] },
      { char: '💓', name: 'Beating Heart', tags: ['pulse', 'thump'] },
      { char: '💗', name: 'Growing Heart', tags: ['excited', 'warm'] },
      { char: '💖', name: 'Sparkling Heart', tags: ['sparkle', 'magic'] },
      { char: '💘', name: 'Heart with Arrow', tags: ['cupid', 'crush'] },
      { char: '💝', name: 'Heart with Ribbon', tags: ['gift', 'present', 'valentine'] },
      { char: '💟', name: 'Heart Decoration', tags: ['badge'] },
      { char: '💌', name: 'Love Letter', tags: ['mail', 'message', 'envelope'] },
      { char: '💋', name: 'Kiss Mark', tags: ['lips', 'kiss', 'flirt'] },
      { char: '🫂', name: 'People Hugging', tags: ['hug', 'comfort', 'support'] }
    ]
  },
  {
    id: 'work',
    name: 'Work, Business & ERP',
    icon: Briefcase,
    emojis: [
      { char: '💼', name: 'Briefcase', tags: ['work', 'office', 'job', 'business'] },
      { char: '📁', name: 'File Folder', tags: ['files', 'directory', 'docs'] },
      { char: '📂', name: 'Open File Folder', tags: ['folder', 'browse'] },
      { char: '📄', name: 'Page Facing Up', tags: ['document', 'page', 'pdf', 'text'] },
      { char: '📃', name: 'Page with Curl', tags: ['contract', 'report', 'sheet'] },
      { char: '📊', name: 'Bar Chart', tags: ['metrics', 'analytics', 'statistics', 'graph'] },
      { char: '📈', name: 'Chart Increasing', tags: ['growth', 'sales', 'profit', 'up'] },
      { char: '📉', name: 'Chart Decreasing', tags: ['loss', 'drop', 'down'] },
      { char: '📑', name: 'Bookmark Tabs', tags: ['tabs', 'organize', 'records'] },
      { char: '📋', name: 'Clipboard', tags: ['task', 'audit', 'checklist', 'todo'] },
      { char: '📌', name: 'Pushpin', tags: ['pin', 'notice', 'important'] },
      { char: '📍', name: 'Round Pushpin', tags: ['location', 'place', 'marker'] },
      { char: '📎', name: 'Paperclip', tags: ['attachment', 'attach', 'file'] },
      { char: '🖇️', name: 'Linked Paperclips', tags: ['linked', 'joined'] },
      { char: '📏', name: 'Straight Ruler', tags: ['measure', 'meters', 'fabric'] },
      { char: '📐', name: 'Triangular Ruler', tags: ['specs', 'blueprint', 'technical'] },
      { char: '✂️', name: 'Scissors', tags: ['cut', 'fabric', 'tailor', 'sample'] },
      { char: '📦', name: 'Package / Box', tags: ['carton', 'dispatch', 'delivery', 'inventory', 'shipment'] },
      { char: '🏷️', name: 'Label / Tag', tags: ['price', 'sku', 'barcode', 'tag'] },
      { char: '💰', name: 'Money Bag', tags: ['cash', 'finance', 'payment', 'revenue'] },
      { char: '💵', name: 'Dollar Banknote', tags: ['currency', 'money', 'billing'] },
      { char: '💳', name: 'Credit Card', tags: ['payment', 'card', 'invoice'] },
      { char: '🧾', name: 'Receipt', tags: ['bill', 'challan', 'invoice', 'expense'] },
      { char: '✉️', name: 'Envelope', tags: ['mail', 'message', 'letter'] },
      { char: '📧', name: 'E-Mail', tags: ['email', 'inbox'] },
      { char: '📥', name: 'Inbox Tray', tags: ['incoming', 'received', 'inward'] },
      { char: '📤', name: 'Outbox Tray', tags: ['outgoing', 'sent', 'outward'] },
      { char: '📞', name: 'Telephone Receiver', tags: ['call', 'phone', 'contact'] },
      { char: '📱', name: 'Mobile Phone', tags: ['cell', 'smartphone'] },
      { char: '💻', name: 'Laptop', tags: ['computer', 'pc', 'work'] },
      { char: '🖥️', name: 'Desktop Computer', tags: ['workstation', 'monitor'] },
      { char: '🖨️', name: 'Printer', tags: ['print', 'barcode', 'challan', 'label'] },
      { char: '🏭', name: 'Factory', tags: ['mill', 'manufacturing', 'plant', 'production'] },
      { char: '🏢', name: 'Office Building', tags: ['headquarters', 'company'] },
      { char: '🚚', name: 'Delivery Truck', tags: ['transport', 'dispatch', 'logistics', 'vehicle'] },
      { char: '🚛', name: 'Articulated Lorry', tags: ['freight', 'cargo', 'truck'] },
      { char: '🛒', name: 'Shopping Cart', tags: ['orders', 'purchase', 'buy'] }
    ]
  },
  {
    id: 'status',
    name: 'Status, Alerts & Badges',
    icon: AlertCircle,
    emojis: [
      { char: '✅', name: 'Check Mark Button', tags: ['done', 'ok', 'pass', 'complete', 'verified', 'yes'] },
      { char: '✔️', name: 'Check Mark', tags: ['done', 'tick', 'approved'] },
      { char: '☑️', name: 'Check Box with Check', tags: ['checked', 'task'] },
      { char: '❌', name: 'Cross Mark', tags: ['no', 'fail', 'cancel', 'rejected', 'wrong'] },
      { char: '❎', name: 'Cross Mark Button', tags: ['close', 'error'] },
      { char: '⚠️', name: 'Warning', tags: ['alert', 'caution', 'notice', 'hazard'] },
      { char: '🚨', name: 'Police Car Light / Siren', tags: ['emergency', 'urgent', 'sos', 'critical'] },
      { char: '🛑', name: 'Stop Sign', tags: ['halt', 'stop', 'block'] },
      { char: '⛔', name: 'No Entry', tags: ['forbidden', 'restricted'] },
      { char: '🚫', name: 'Prohibited', tags: ['ban', 'disabled'] },
      { char: '💯', name: 'Hundred Points', tags: ['perfect', 'score', '100', 'great'] },
      { char: '🔥', name: 'Fire', tags: ['hot', 'lit', 'urgent', 'trending', 'burn'] },
      { char: '✨', name: 'Sparkles', tags: ['clean', 'new', 'elite', 'magic', 'fresh'] },
      { char: '🌟', name: 'Glowing Star', tags: ['super', 'star', 'featured'] },
      { char: '⭐', name: 'Star', tags: ['favorite', 'rating', 'important'] },
      { char: '⚡', name: 'High Voltage', tags: ['fast', 'instant', 'quick', 'electric'] },
      { char: '💥', name: 'Collision', tags: ['boom', 'blast', 'impact'] },
      { char: '🚀', name: 'Rocket', tags: ['launch', 'deploy', 'fast', 'blastoff', 'growth'] },
      { char: '🎉', name: 'Party Popper', tags: ['celebrate', 'congrats', 'cheers', 'release'] },
      { char: '🎊', name: 'Confetti Ball', tags: ['party', 'event'] },
      { char: '🎯', name: 'Direct Hit / Bullseye', tags: ['target', 'goal', 'accurate', 'hit'] },
      { char: '💡', name: 'Light Bulb', tags: ['idea', 'tip', 'solution', 'smart'] },
      { char: '⏳', name: 'Hourglass Not Done', tags: ['pending', 'wait', 'in progress', 'time'] },
      { char: '⌛', name: 'Hourglass Done', tags: ['timeout', 'finished'] },
      { char: '⏰', name: 'Alarm Clock', tags: ['reminder', 'schedule', 'wake'] },
      { char: '⏱️', name: 'Stopwatch', tags: ['timer', 'duration', 'speed'] },
      { char: '🔔', name: 'Bell', tags: ['notification', 'alert', 'ring'] },
      { char: '🔕', name: 'Bell with Slash', tags: ['mute', 'silent'] },
      { char: '💬', name: 'Speech Balloon', tags: ['comment', 'chat', 'talk', 'message'] },
      { char: '💭', name: 'Thought Balloon', tags: ['thinking', 'idea'] },
      { char: '📢', name: 'Loudspeaker', tags: ['announcement', 'broadcast', 'public'] },
      { char: '📣', name: 'Megaphone', tags: ['cheer', 'shout', 'news'] },
      { char: '🔒', name: 'Locked', tags: ['security', 'private', 'secure'] },
      { char: '🔓', name: 'Unlocked', tags: ['open', 'public', 'access'] },
      { char: '🔑', name: 'Key', tags: ['password', 'auth', 'token'] },
      { char: '🛠️', name: 'Hammer and Wrench', tags: ['tools', 'fix', 'maintenance', 'config'] },
      { char: '⚙️', name: 'Gear', tags: ['settings', 'preferences', 'engine'] },
      { char: '🔄', name: 'Counterclockwise Arrows', tags: ['sync', 'refresh', 'repeat', 'reload'] }
    ]
  },
  {
    id: 'food',
    name: 'Food & Drinks',
    icon: Coffee,
    emojis: [
      { char: '☕', name: 'Hot Beverage / Coffee', tags: ['tea', 'chai', 'cafe', 'break'] },
      { char: '🍵', name: 'Teacup Without Handle', tags: ['green tea', 'matcha'] },
      { char: '🧃', name: 'Beverage Box', tags: ['juice'] },
      { char: '🥤', name: 'Cup with Straw', tags: ['soda', 'drink'] },
      { char: '🧋', name: 'Bubble Tea', tags: ['boba', 'tea'] },
      { char: '🍕', name: 'Pizza', tags: ['food', 'lunch', 'slice'] },
      { char: '🍔', name: 'Hamburger', tags: ['burger', 'fast food'] },
      { char: '🍟', name: 'French Fries', tags: ['fries', 'snack'] },
      { char: '🥪', name: 'Sandwich', tags: ['lunch', 'bread'] },
      { char: '🥗', name: 'Green Salad', tags: ['healthy', 'diet'] },
      { char: '🍿', name: 'Popcorn', tags: ['snack', 'movie'] },
      { char: '🍜', name: 'Steaming Bowl', tags: ['noodles', 'ramen', 'soup'] },
      { char: '🍛', name: 'Curry Rice', tags: ['curry', 'indian', 'dinner'] },
      { char: '🍚', name: 'Cooked Rice', tags: ['rice', 'grain'] },
      { char: '🍱', name: 'Bento Box', tags: ['lunch box', 'meal'] },
      { char: '🍣', name: 'Sushi', tags: ['japanese', 'fish'] },
      { char: '🍰', name: 'Shortcake', tags: ['cake', 'dessert', 'sweet'] },
      { char: '🎂', name: 'Birthday Cake', tags: ['celebrate', 'birthday'] },
      { char: '🍩', name: 'Doughnut', tags: ['donut', 'sweet'] },
      { char: '🍪', name: 'Cookie', tags: ['biscuit', 'chocolate'] },
      { char: '🍫', name: 'Chocolate Bar', tags: ['candy', 'sweet'] },
      { char: '🍬', name: 'Candy', tags: ['sweet'] },
      { char: '🍎', name: 'Red Apple', tags: ['fruit', 'healthy'] },
      { char: '🍌', name: 'Banana', tags: ['fruit'] },
      { char: '🍇', name: 'Grapes', tags: ['fruit'] },
      { char: '🍓', name: 'Strawberry', tags: ['berry', 'fruit'] },
      { char: '🥭', name: 'Mango', tags: ['aam', 'summer', 'fruit'] },
      { char: '🥥', name: 'Coconut', tags: ['nariyal'] },
      { char: '🍽️', name: 'Fork and Knife with Plate', tags: ['dinner', 'dining', 'restaurant'] }
    ]
  },
  {
    id: 'travel',
    name: 'Travel, Places & Sports',
    icon: Compass,
    emojis: [
      { char: '🚗', name: 'Automobile', tags: ['car', 'drive'] },
      { char: '🚕', name: 'Taxi', tags: ['cab', 'ride'] },
      { char: '🚙', name: 'Sport Utility Vehicle', tags: ['jeep', 'car'] },
      { char: '🚌', name: 'Bus', tags: ['transit'] },
      { char: '🏎️', name: 'Racing Car', tags: ['f1', 'speed', 'fast'] },
      { char: '🛵', name: 'Motor Scooter', tags: ['bike', 'delivery'] },
      { char: '🏍️', name: 'Motorcycle', tags: ['bike'] },
      { char: '🚲', name: 'Bicycle', tags: ['cycle'] },
      { char: '✈️', name: 'Airplane', tags: ['flight', 'travel', 'trip'] },
      { char: '🛫', name: 'Airplane Departure', tags: ['takeoff', 'leaving'] },
      { char: '🛬', name: 'Airplane Arrival', tags: ['landing', 'arrived'] },
      { char: '🚁', name: 'Helicopter', tags: ['chopper'] },
      { char: '🚂', name: 'Locomotive', tags: ['train', 'rail'] },
      { char: '🚆', name: 'Train', tags: ['metro', 'railway'] },
      { char: '🚢', name: 'Ship', tags: ['cargo', 'container', 'sea'] },
      { char: '🏝️', name: 'Desert Island', tags: ['beach', 'vacation', 'holiday'] },
      { char: '⛰️', name: 'Mountain', tags: ['peak', 'hike'] },
      { char: '🏕️', name: 'Camping', tags: ['tent', 'outdoor'] },
      { char: '🏠', name: 'House', tags: ['home'] },
      { char: '🏡', name: 'House with Garden', tags: ['residence'] },
      { char: '⚽', name: 'Soccer Ball', tags: ['football', 'sport'] },
      { char: '🏀', name: 'Basketball', tags: ['nba', 'ball'] },
      { char: '🏏', name: 'Cricket Game', tags: ['ipl', 'bat', 'ball', 'sports'] },
      { char: '🎾', name: 'Tennis', tags: ['match'] },
      { char: '🏆', name: 'Trophy', tags: ['winner', 'champion', 'first', 'cup'] },
      { char: '🥇', name: '1st Place Medal', tags: ['gold', 'winner'] },
      { char: '🥈', name: '2nd Place Medal', tags: ['silver'] },
      { char: '🥉', name: '3rd Place Medal', tags: ['bronze'] },
      { char: '🎖️', name: 'Military Medal', tags: ['honor'] },
      { char: '🇮🇳', name: 'Flag: India', tags: ['india', 'tricolor', 'bharat'] }
    ]
  }
];

const DEFAULT_RECENTS = ['👍', '❤️', '😊', '😂', '🔥', '🎉', '👏', '🙏', '✅', '💯', '🚀', '✨', '📦', '💡', '⚠️', '⏳'];

const GIPHY_API_KEY = 'sXpGFDGZs0Dv1mmNFvYaGUvYwKX0PWIh';
const GIPHY_LIMIT = 24;
const GIF_CATEGORY_KEYWORDS = {
  all: '',
  thumbs_up: 'thumbs up',
  celebration: 'celebration',
  work: 'work office',
  approved: 'approved',
  mind_blown: 'mind blown',
  funny: 'funny memes',
  thank_you: 'thank you'
};

export default function EmojiPickerPopover({
  isOpen,
  onClose,
  onSelectEmoji,
  onSelectSticker,
  onSelectGif,
  onOpenStickerMaker,
  extraCustomStickers = [],
  initialTab = 'emoji',
  containerStyle = {}
}) {
  const [activeTab, setActiveTab] = useState(initialTab || 'emoji'); // 'emoji' | 'sticker' | 'gif'
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('recent');
  const [activeStickerPack, setActiveStickerPack] = useState('workplace');
  const [activeGifCategory, setActiveGifCategory] = useState('all');
  const [customGifUrl, setCustomGifUrl] = useState('');
  const [showCustomUrlInput, setShowCustomUrlInput] = useState(false);
  const [customUrlError, setCustomUrlError] = useState(false);
  const [hoveredItem, setHoveredItem] = useState(null);

  // Custom, recent & favorite stickers
  const [customStickers, setCustomStickers] = useState(() => loadCustomStickers());
  const [favoriteStickerIds, setFavoriteStickerIds] = useState(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem('phoenix_fav_stickers') || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch { return []; }
  });
  const [recentStickerIds, setRecentStickerIds] = useState(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem('phoenix_recent_stickers') || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch { return []; }
  });
  const fileInputRef = useRef(null);

  // Live Giphy Search & Infinite Scroll State
  const [liveGifs, setLiveGifs] = useState([]);
  const [gifOffset, setGifOffset] = useState(0);
  const [loadingGifs, setLoadingGifs] = useState(false);
  const [hasMoreGifs, setHasMoreGifs] = useState(true);

  const [recentEmojis, setRecentEmojis] = useState(() => {
    try {
      const stored = localStorage.getItem('phoenix_chat_recent_emojis');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {}
    return DEFAULT_RECENTS;
  });

  const scrollRef = useRef(null);
  const categoryHeadersRef = useRef({});
  const searchInputRef = useRef(null);

  // Live Giphy search fetcher
  const fetchLiveGifs = useCallback(async (reset = false) => {
    try {
      setLoadingGifs(true);
      const currentOffset = reset ? 0 : gifOffset;
      const q = searchQuery.trim();
      let url = '';

      if (q) {
        url = `https://api.giphy.com/v1/gifs/search?api_key=${GIPHY_API_KEY}&q=${encodeURIComponent(q)}&limit=${GIPHY_LIMIT}&offset=${currentOffset}&rating=g`;
      } else {
        const catKeyword = GIF_CATEGORY_KEYWORDS[activeGifCategory] || '';
        if (!catKeyword) {
          url = `https://api.giphy.com/v1/gifs/trending?api_key=${GIPHY_API_KEY}&limit=${GIPHY_LIMIT}&offset=${currentOffset}&rating=g`;
        } else {
          url = `https://api.giphy.com/v1/gifs/search?api_key=${GIPHY_API_KEY}&q=${encodeURIComponent(catKeyword)}&limit=${GIPHY_LIMIT}&offset=${currentOffset}&rating=g`;
        }
      }

      const res = await fetch(url);
      if (!res.ok) throw new Error('Failed to fetch from Giphy');
      const data = await res.json();
      const mapped = (data.data || []).map((item) => ({
        id: item.id,
        title: item.title || 'GIF',
        previewUrl: item.images?.fixed_width?.url || item.images?.downsized?.url || item.images?.original?.url,
        url: item.images?.original?.url || item.images?.fixed_width?.url
      })).filter((g) => g.previewUrl);

      setLiveGifs((prev) => (reset ? mapped : [...prev, ...mapped]));
      setGifOffset(currentOffset + mapped.length);
      setHasMoreGifs(mapped.length >= GIPHY_LIMIT);
    } catch (err) {
      console.warn('Giphy live fetch failed, using curated fallback', err);
      if (reset) {
        setLiveGifs([]);
      }
    } finally {
      setLoadingGifs(false);
    }
  }, [searchQuery, activeGifCategory, gifOffset]);

  // Debounced live search whenever search query or category chip changes
  useEffect(() => {
    if (!isOpen || activeTab !== 'gif') return;
    const timer = setTimeout(() => {
      fetchLiveGifs(true);
    }, 280);
    return () => clearTimeout(timer);
  }, [searchQuery, activeGifCategory, activeTab, isOpen]);

  // Infinite scroll listener for GIF tab
  const handleGifScroll = (e) => {
    const { scrollTop, scrollHeight, clientHeight } = e.currentTarget;
    if (scrollHeight - scrollTop - clientHeight < 150 && !loadingGifs && hasMoreGifs) {
      fetchLiveGifs(false);
    }
  };

  // Custom Sticker File Uploader
  const handleUploadSticker = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2.5 * 1024 * 1024) {
      alert('Sticker image size should be under 2.5 MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const title = file.name.replace(/\.[^/.]+$/, '').slice(0, 24);
      const newStk = {
        id: 'cstk_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        title: title || 'Custom Sticker',
        pack: 'custom',
        tags: ['custom', title.toLowerCase()],
        url: reader.result
      };
      const updated = saveCustomSticker(newStk);
      setCustomStickers(updated);
      setActiveStickerPack('custom');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleDeleteSticker = (e, id) => {
    e.preventDefault();
    e.stopPropagation();
    const updated = deleteCustomSticker(id);
    setCustomStickers(updated);
  };

  // Sync initial tab when popover opens
  useEffect(() => {
    if (isOpen) {
      if (initialTab) {
        setActiveTab(initialTab);
      }
      setTimeout(() => {
        if (searchInputRef.current) searchInputRef.current.focus();
      }, 50);

      const handleEscape = (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onClose?.();
        }
      };
      window.addEventListener('keydown', handleEscape, true);
      return () => window.removeEventListener('keydown', handleEscape, true);
    } else {
      setSearchQuery('');
      setHoveredItem(null);
      setShowCustomUrlInput(false);
      setCustomGifUrl('');
    }
  }, [isOpen, initialTab, onClose]);

  // Handle emoji selection + save to recent
  const handlePickEmoji = (char, name) => {
    if (onSelectEmoji) onSelectEmoji(char);
    setRecentEmojis((prev) => {
      const updated = [char, ...prev.filter((e) => e !== char)].slice(0, 32);
      try {
        localStorage.setItem('phoenix_chat_recent_emojis', JSON.stringify(updated));
      } catch (e) {}
      return updated;
    });
  };

  // Handle Sticker selection
  const handlePickSticker = (sticker) => {
    const sId = String(sticker.id || sticker.url || '');
    if (sId) {
      setRecentStickerIds((prev) => {
        const next = [sId, ...prev.filter((id) => id !== sId)].slice(0, 24);
        try { localStorage.setItem('phoenix_recent_stickers', JSON.stringify(next)); } catch {}
        return next;
      });
    }
    if (onSelectSticker) {
      onSelectSticker(sticker);
    }
    if (onClose) onClose();
  };

  const toggleFavoriteSticker = (e, stickerId) => {
    e.stopPropagation();
    const sId = String(stickerId || '');
    if (!sId) return;
    setFavoriteStickerIds((prev) => {
      const next = prev.includes(sId) ? prev.filter((id) => id !== sId) : [sId, ...prev].slice(0, 48);
      try { localStorage.setItem('phoenix_fav_stickers', JSON.stringify(next)); } catch {}
      return next;
    });
  };

  // Handle GIF selection
  const handlePickGif = (gif) => {
    if (onSelectGif) {
      onSelectGif(gif);
    }
    if (onClose) onClose();
  };

  // Send custom GIF URL
  const handleSendCustomGif = (e) => {
    if (e) e.preventDefault();
    const trimmed = customGifUrl.trim();
    if (!trimmed || !/^https?:\/\//i.test(trimmed)) {
      setCustomUrlError(true);
      return;
    }
    setCustomUrlError(false);
    if (onSelectGif) {
      onSelectGif({
        id: 'custom_' + Date.now(),
        title: 'Animated GIF',
        url: trimmed,
        previewUrl: trimmed
      });
    }
    setCustomGifUrl('');
    setShowCustomUrlInput(false);
    if (onClose) onClose();
  };

  // Build searchable index for emojis
  const filteredCategories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const recentObjs = recentEmojis.map((char) => {
      for (const cat of EMOJI_CATEGORIES) {
        const match = cat.emojis.find((e) => e.char === char);
        if (match) return match;
      }
      return { char, name: 'Emoji', tags: [] };
    });

    return EMOJI_CATEGORIES.map((cat) => {
      let emojis = cat.id === 'recent' ? recentObjs : cat.emojis;
      if (q) {
        emojis = emojis.filter(
          (e) =>
            e.char.includes(q) ||
            e.name.toLowerCase().includes(q) ||
            (e.tags && e.tags.some((t) => t.toLowerCase().includes(q)))
        );
      }
      return { ...cat, emojis };
    }).filter((cat) => cat.emojis.length > 0);
  }, [searchQuery, recentEmojis]);

  // All stickers including custom (local + synced backend)
  const mergedCustomStickers = useMemo(() => {
    const serverCustom = (extraCustomStickers || []).map((s) => ({
      id: s.id || s.url,
      url: s.url,
      title: s.label || 'Custom Sticker',
      pack: 'custom',
      tags: ['custom'],
    }));
    const seen = new Set(customStickers.map((s) => String(s.id)));
    return [...customStickers, ...serverCustom.filter((s) => !seen.has(String(s.id)))];
  }, [customStickers, extraCustomStickers]);

  const allStickers = useMemo(() => {
    return [...mergedCustomStickers, ...STICKERS];
  }, [mergedCustomStickers]);

  // Build filtered stickers
  const filteredStickers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      return allStickers.filter((s) => {
        return (
          (s.title || '').toLowerCase().includes(q) ||
          (s.tags && s.tags.some((t) => t.toLowerCase().includes(q)))
        );
      });
    }
    if (activeStickerPack === 'favorites') {
      return allStickers.filter((s) => favoriteStickerIds.includes(String(s.id || s.url)));
    }
    if (activeStickerPack === 'recent') {
      return recentStickerIds
        .map((id) => allStickers.find((s) => String(s.id || s.url) === String(id)))
        .filter(Boolean);
    }
    if (activeStickerPack === 'custom') {
      return mergedCustomStickers;
    }
    return STICKERS.filter((s) => s.pack === activeStickerPack);
  }, [searchQuery, activeStickerPack, allStickers, mergedCustomStickers, favoriteStickerIds, recentStickerIds]);

  // Build filtered GIFs (curated fallback)
  const filteredGifs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      return CURATED_GIFS.filter((g) => {
        return (
          g.title.toLowerCase().includes(q) ||
          g.category.toLowerCase().includes(q) ||
          (g.tags && g.tags.some((t) => t.toLowerCase().includes(q)))
        );
      });
    }
    if (activeGifCategory === 'all') {
      return CURATED_GIFS;
    }
    return CURATED_GIFS.filter((g) => g.category === activeGifCategory);
  }, [searchQuery, activeGifCategory]);

  // Active GIFs to display (prioritize live Giphy results, graceful fallback to curated)
  const displayGifs = useMemo(() => {
    if (liveGifs && liveGifs.length > 0) return liveGifs;
    return filteredGifs;
  }, [liveGifs, filteredGifs]);

  const scrollToCategory = (catId) => {
    setActiveCategory(catId);
    setSearchQuery('');
    const target = categoryHeadersRef.current[catId];
    if (target && scrollRef.current) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  if (!isOpen) return null;

  return (
    <>
      {/* Invisible backdrop click-catcher */}
      <div
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 99990,
          cursor: 'default'
        }}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }}
      />

      {/* Main Glassmorphic Media Picker Container */}
      <div
        className="phoenix-emoji-popover"
        style={{
          height: '465px',
          maxHeight: 'min(465px, 80vh)',
          background: 'rgba(15, 23, 42, 0.97)',
          borderRadius: '16px',
          border: '1px solid rgba(148, 163, 184, 0.28)',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.65), inset 0 1px 0 rgba(255, 255, 255, 0.1)',
          display: 'flex',
          flexDirection: 'column',
          zIndex: 99995,
          overflow: 'hidden',
          animation: 'emojiPopoverIn 0.18s cubic-bezier(0.16, 1, 0.3, 1)',
          boxSizing: 'border-box',
          fontFamily: 'inherit',
          ...containerStyle
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <style>{`
          @keyframes emojiPopoverIn {
            from {
              opacity: 0;
              transform: translateY(8px) scale(0.96);
            }
            to {
              opacity: 1;
              transform: translateY(0) scale(1);
            }
          }
          .phoenix-media-top-tabs {
            display: flex;
            align-items: center;
            background: rgba(11, 17, 32, 0.92);
            padding: 5px;
            gap: 5px;
            border-bottom: 1px solid rgba(148, 163, 184, 0.2);
          }
          .phoenix-media-tab-btn {
            flex: 1;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 6px;
            padding: 7px 10px;
            background: transparent;
            border: 1px solid transparent;
            border-radius: 9px;
            font-size: 0.78rem;
            font-weight: 700;
            color: #94a3b8;
            cursor: pointer;
            transition: all 0.15s ease;
          }
          .phoenix-media-tab-btn:hover {
            color: #f8fafc;
            background: rgba(30, 41, 59, 0.75);
          }
          .phoenix-media-tab-btn.active {
            background: rgba(37, 99, 235, 0.85);
            color: #ffffff;
            border-color: rgba(96, 165, 250, 0.45);
            box-shadow: 0 2px 10px rgba(37, 99, 235, 0.35);
          }
          .phoenix-emoji-item {
            display: flex;
            align-items: center;
            justify-content: center;
            width: 36px;
            height: 36px;
            padding: 0;
            margin: 0;
            background: transparent;
            border: none;
            border-radius: 8px;
            font-size: 1.35rem;
            line-height: 1;
            cursor: pointer;
            transition: transform 0.1s cubic-bezier(0.34, 1.56, 0.64, 1), background-color 0.12s ease;
            user-select: none;
            box-sizing: border-box;
          }
          .phoenix-emoji-item:hover {
            background-color: rgba(56, 189, 248, 0.16);
            transform: scale(1.25);
            z-index: 5;
          }
          .phoenix-emoji-item:active {
            transform: scale(0.95);
          }
          .phoenix-emoji-cat-btn {
            display: flex;
            align-items: center;
            justify-content: center;
            width: 30px;
            height: 30px;
            border: none;
            background: transparent;
            border-radius: 6px;
            color: #94a3b8;
            cursor: pointer;
            transition: all 0.15s ease;
            padding: 0;
          }
          .phoenix-emoji-cat-btn:hover {
            background: rgba(30, 41, 59, 0.85);
            color: #f8fafc;
          }
          .phoenix-emoji-cat-btn.active {
            background: rgba(59, 130, 246, 0.22);
            color: #60a5fa;
          }
          .phoenix-sticker-card {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            padding: 6px;
            border-radius: 12px;
            border: 1px solid rgba(148, 163, 184, 0.16);
            background: rgba(30, 41, 59, 0.72);
            cursor: pointer;
            transition: all 0.18s cubic-bezier(0.34, 1.56, 0.64, 1);
            user-select: none;
            box-sizing: border-box;
          }
          .phoenix-sticker-card:hover {
            background: rgba(30, 41, 59, 0.95);
            border-color: rgba(56, 189, 248, 0.4);
            transform: translateY(-2px) scale(1.06);
            box-shadow: 0 6px 14px -3px rgba(0, 0, 0, 0.45);
            z-index: 5;
          }
          .phoenix-sticker-card:active {
            transform: scale(0.96);
          }
          .phoenix-gif-card {
            position: relative;
            border-radius: 10px;
            overflow: hidden;
            background: #0f172a;
            cursor: pointer;
            transition: transform 0.16s ease, box-shadow 0.16s ease;
            display: flex;
            align-items: center;
            justify-content: center;
          }
          .phoenix-gif-card:hover {
            transform: scale(1.02);
            box-shadow: 0 6px 16px -2px rgba(0, 0, 0, 0.5);
            z-index: 5;
          }
          .phoenix-pill-filter-chip {
            padding: 5px 12px !important;
            border-radius: 9999px !important;
            font-size: 0.74rem !important;
            font-weight: 700 !important;
            border: 1px solid rgba(148, 163, 184, 0.28) !important;
            background: rgba(30, 41, 59, 0.85) !important;
            color: #e2e8f0 !important;
            cursor: pointer !important;
            white-space: nowrap !important;
            flex-shrink: 0 !important;
            flex: 0 0 auto !important;
            min-width: max-content !important;
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            line-height: 1.3 !important;
            transition: all 0.15s ease !important;
            box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2) !important;
            user-select: none !important;
          }
          .phoenix-pill-filter-chip:hover {
            background: rgba(51, 65, 85, 0.95) !important;
            color: #ffffff !important;
            border-color: rgba(56, 189, 248, 0.45) !important;
          }
          .phoenix-pill-filter-chip.active {
            background: #2563eb !important;
            color: #ffffff !important;
            border-color: #60a5fa !important;
            box-shadow: 0 2px 8px rgba(37, 99, 235, 0.4) !important;
          }
          .phoenix-pill-container {
            display: flex !important;
            align-items: center !important;
            gap: 6px !important;
            overflow-x: auto !important;
            white-space: nowrap !important;
            scrollbar-width: none !important;
            -ms-overflow-style: none !important;
            -webkit-overflow-scrolling: touch !important;
          }
          .phoenix-pill-container::-webkit-scrollbar {
            display: none !important;
          }
          .phoenix-media-scroll-body::-webkit-scrollbar {
            width: 6px;
          }
          .phoenix-media-scroll-body::-webkit-scrollbar-track {
            background: transparent;
          }
          .phoenix-media-scroll-body::-webkit-scrollbar-thumb {
            background: #cbd5e1;
            border-radius: 4px;
          }
          .phoenix-media-scroll-body::-webkit-scrollbar-thumb:hover {
            background: #94a3b8;
          }
        `}</style>

        {/* 1. Top Segmented Tabs: Emoji | Stickers | GIFs */}
        <div className="phoenix-media-top-tabs">
          <button
            type="button"
            className={`phoenix-media-tab-btn ${activeTab === 'emoji' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('emoji');
              setSearchQuery('');
              setHoveredItem(null);
            }}
          >
            <Smile size={14} />
            <span>Emoji</span>
          </button>
          <button
            type="button"
            className={`phoenix-media-tab-btn ${activeTab === 'sticker' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('sticker');
              setSearchQuery('');
              setHoveredItem(null);
            }}
          >
            <Sparkles size={14} color="#8b5cf6" />
            <span>Stickers</span>
            <span style={{ fontSize: '0.66rem', background: activeTab === 'sticker' ? '#ede9fe' : '#e2e8f0', color: activeTab === 'sticker' ? '#7c3aed' : '#64748b', padding: '1px 5px', borderRadius: '10px' }}>
              {allStickers.length}
            </span>
          </button>
          <button
            type="button"
            className={`phoenix-media-tab-btn ${activeTab === 'gif' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('gif');
              setSearchQuery('');
              setHoveredItem(null);
            }}
          >
            <Film size={14} color="#0284c7" />
            <span>GIFs</span>
            <span style={{ fontSize: '0.66rem', background: activeTab === 'gif' ? '#e0f2fe' : '#e2e8f0', color: activeTab === 'gif' ? '#0369a1' : '#64748b', padding: '1px 5px', borderRadius: '10px' }}>
              {liveGifs.length > 0 ? `${liveGifs.length}+` : CURATED_GIFS.length}
            </span>
          </button>
        </div>

        {/* 2. Top Search Header */}
        <div
          style={{
            padding: '8px 12px 6px 12px',
            borderBottom: '1px solid rgba(148, 163, 184, 0.18)',
            background: 'rgba(11, 17, 32, 0.85)',
            boxSizing: 'border-box'
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '10px',
              padding: '6px 10px',
              transition: 'border-color 0.15s, box-shadow 0.15s'
            }}
          >
            <Search size={14} style={{ color: '#94a3b8', flexShrink: 0 }} />
            <input
              ref={searchInputRef}
              type="text"
              placeholder={
                activeTab === 'emoji'
                  ? 'Search emojis...'
                  : activeTab === 'sticker'
                  ? 'Search stickers (approved, done, textile)...'
                  : 'Search GIFs (celebrate, thumbs up, rush)...'
              }
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                flex: 1,
                border: 'none',
                background: 'transparent',
                outline: 'none',
                fontSize: '0.82rem',
                color: '#0f172a',
                padding: 0,
                width: '100%'
              }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  if (searchInputRef.current) searchInputRef.current.focus();
                }}
                style={{
                  border: 'none',
                  background: 'none',
                  cursor: 'pointer',
                  padding: 0,
                  display: 'flex',
                  color: '#94a3b8'
                }}
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        {/* ============================================================== */}
        {/* TAB 1: EMOJI CONTENT                                            */}
        {/* ============================================================== */}
        {activeTab === 'emoji' && (
          <>
            {/* Category Tab Navigation Bar */}
            {!searchQuery && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '4px 10px',
                  borderBottom: '1px solid rgba(148, 163, 184, 0.18)',
                  background: 'rgba(11, 17, 32, 0.9)',
                  boxSizing: 'border-box'
                }}
              >
                {EMOJI_CATEGORIES.map((cat) => {
                  const IconComp = cat.icon;
                  const isActive = activeCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      title={cat.name}
                      onClick={() => scrollToCategory(cat.id)}
                      className={`phoenix-emoji-cat-btn ${isActive ? 'active' : ''}`}
                    >
                      <IconComp size={15} />
                    </button>
                  );
                })}
              </div>
            )}

            {/* Scrollable Emoji Grid Body */}
            <div
              ref={scrollRef}
              className="phoenix-media-scroll-body"
              style={{
                flex: 1,
                overflowY: 'auto',
                padding: '8px 12px',
                boxSizing: 'border-box'
              }}
            >
              {filteredCategories.length === 0 ? (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    height: '100%',
                    color: '#94a3b8',
                    gap: '8px',
                    padding: '24px 0'
                  }}
                >
                  <Smile size={32} style={{ opacity: 0.5 }} />
                  <div style={{ fontSize: '0.85rem', fontWeight: 600 }}>No emojis found</div>
                  <div style={{ fontSize: '0.74rem' }}>Try searching for &quot;fire&quot;, &quot;star&quot;, or &quot;done&quot;</div>
                </div>
              ) : (
                filteredCategories.map((cat) => (
                  <div
                    key={cat.id}
                    ref={(el) => {
                      categoryHeadersRef.current[cat.id] = el;
                    }}
                    style={{ marginBottom: '14px' }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        letterSpacing: '0.04em',
                        color: '#94a3b8',
                        padding: '4px 2px 6px 2px',
                        position: 'sticky',
                        top: 0,
                        background: 'rgba(15, 23, 42, 0.96)',
                        zIndex: 2
                      }}
                    >
                      <span>{cat.name}</span>
                      <span style={{ fontSize: '0.68rem', color: '#94a3b8', fontWeight: 600 }}>
                        {cat.emojis.length}
                      </span>
                    </div>

                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(8, 1fr)',
                        gap: '3px',
                        justifyItems: 'center'
                      }}
                    >
                      {cat.emojis.map((item, idx) => (
                        <button
                          key={`${cat.id}-${item.char}-${idx}`}
                          type="button"
                          className="phoenix-emoji-item"
                          title={item.name}
                          onMouseEnter={() => setHoveredItem({ type: 'emoji', ...item })}
                          onMouseLeave={() => setHoveredItem(null)}
                          onClick={() => handlePickEmoji(item.char, item.name)}
                        >
                          {item.char}
                        </button>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          </>
        )}

        {/* ============================================================== */}
        {/* TAB 2: STICKERS CONTENT                                        */}
        {/* ============================================================== */}
        {activeTab === 'sticker' && (
          <>
            {/* Hidden file input for custom transparent stickers */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/webp,image/jpeg,image/gif"
              onChange={handleUploadSticker}
              style={{ display: 'none' }}
            />

            {/* Sticker Pack Horizontal Filter Tabs */}
            {!searchQuery && (
              <div
                className="phoenix-pill-container"
                style={{
                  padding: '8px 12px',
                  borderBottom: '1px solid rgba(148, 163, 184, 0.18)',
                  background: 'rgba(11, 17, 32, 0.9)',
                  boxSizing: 'border-box'
                }}
              >
                {[
                  { id: 'recent', name: 'Recent' },
                  { id: 'favorites', name: 'Favorites' },
                  ...STICKER_PACKS,
                ].map((pack) => {
                  const isActive = activeStickerPack === pack.id;
                  const isCustom = pack.id === 'custom';
                  const count =
                    pack.id === 'recent'
                      ? recentStickerIds.length
                      : pack.id === 'favorites'
                        ? favoriteStickerIds.length
                        : isCustom
                          ? mergedCustomStickers.length
                          : STICKERS.filter((s) => s.pack === pack.id).length;
                  return (
                    <button
                      key={pack.id}
                      type="button"
                      className={`phoenix-pill-filter-chip ${isActive ? 'active' : ''}`}
                      onClick={() => setActiveStickerPack(pack.id)}
                    >
                      <span>{pack.name}</span>
                      <span style={{ fontSize: '0.62rem', opacity: 0.8, marginLeft: '3px' }}>
                        ({count})
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Sticker Grid Body */}
            <div
              className="phoenix-media-scroll-body"
              style={{
                flex: 1,
                overflowY: 'auto',
                padding: '10px',
                boxSizing: 'border-box'
              }}
            >
              {filteredStickers.length === 0 && activeStickerPack !== 'custom' ? (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    height: '100%',
                    color: '#94a3b8',
                    gap: '8px',
                    padding: '30px 0'
                  }}
                >
                  <Sparkles size={32} style={{ opacity: 0.5, color: '#8b5cf6' }} />
                  <div style={{ fontSize: '0.85rem', fontWeight: 600 }}>No stickers match your search</div>
                  <div style={{ fontSize: '0.74rem' }}>Try searching &quot;approved&quot;, &quot;namaste&quot;, or &quot;textile&quot;</div>
                </div>
              ) : (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(4, 1fr)',
                    gap: '10px'
                  }}
                >
                  {/* + Upload Custom Sticker & Sticker Maker Studio buttons when in 'custom' pack */}
                  {activeStickerPack === 'custom' && (
                    <>
                      <div
                        className="phoenix-sticker-card"
                        style={{
                          border: '1.5px dashed #8b5cf6',
                          background: '#f5f3ff',
                          minHeight: '94px',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '6px'
                        }}
                        title="Upload your own transparent PNG / WebP sticker"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        <div
                          style={{
                            width: '36px',
                            height: '36px',
                            borderRadius: '50%',
                            background: '#ede9fe',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: '#7c3aed'
                          }}
                        >
                          <Plus size={20} />
                        </div>
                        <span style={{ fontSize: '0.68rem', fontWeight: 800, color: '#6d28d9', textAlign: 'center' }}>
                          + Quick Upload
                        </span>
                      </div>
                      {onOpenStickerMaker && (
                        <div
                          className="phoenix-sticker-card"
                          style={{
                            border: '1.5px dashed #0284c7',
                            background: '#eff6ff',
                            minHeight: '94px',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '6px'
                          }}
                          title="Open Sticker Studio (Cutout shape, outline & caption)"
                          onClick={() => {
                            if (onClose) onClose();
                            onOpenStickerMaker();
                          }}
                        >
                          <div
                            style={{
                              width: '36px',
                              height: '36px',
                              borderRadius: '50%',
                              background: '#dbeafe',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: '#2563eb'
                            }}
                          >
                            <Wand2 size={18} />
                          </div>
                          <span style={{ fontSize: '0.68rem', fontWeight: 800, color: '#1d4ed8', textAlign: 'center' }}>
                            Sticker Maker
                          </span>
                        </div>
                      )}
                    </>
                  )}

                  {filteredStickers.map((sticker) => {
                    const isFav = favoriteStickerIds.includes(String(sticker.id || sticker.url));
                    return (
                    <div
                      key={sticker.id}
                      className="phoenix-sticker-card"
                      style={{ position: 'relative' }}
                      title={sticker.title}
                      onMouseEnter={() => setHoveredItem({ type: 'sticker', ...sticker })}
                      onMouseLeave={() => setHoveredItem(null)}
                      onClick={() => handlePickSticker(sticker)}
                    >
                      <button
                        type="button"
                        title={isFav ? 'Remove from Favorite Stickers' : 'Favorite Sticker'}
                        onClick={(e) => toggleFavoriteSticker(e, sticker.id || sticker.url)}
                        style={{
                          position: 'absolute',
                          top: '4px',
                          left: '4px',
                          background: isFav ? 'rgba(245,158,11,0.9)' : 'rgba(15,23,42,0.55)',
                          color: '#ffffff',
                          border: 'none',
                          borderRadius: '50%',
                          width: '18px',
                          height: '18px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                          padding: 0,
                          zIndex: 10,
                        }}
                      >
                        <Star size={10} fill={isFav ? '#ffffff' : 'none'} />
                      </button>
                      {/* Delete button for custom stickers */}
                      {sticker.pack === 'custom' && (
                        <button
                          type="button"
                          title="Delete custom sticker"
                          onClick={(e) => handleDeleteSticker(e, sticker.id)}
                          style={{
                            position: 'absolute',
                            top: '4px',
                            right: '4px',
                            background: '#ef4444',
                            color: '#ffffff',
                            border: 'none',
                            borderRadius: '50%',
                            width: '18px',
                            height: '18px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                            padding: 0,
                            zIndex: 10,
                            boxShadow: '0 1px 3px rgba(0,0,0,0.2)'
                          }}
                        >
                          <Trash2 size={10} />
                        </button>
                      )}

                      <img
                        src={sticker.url}
                        alt={sticker.title}
                        loading="lazy"
                        style={{
                          width: '72px',
                          height: '72px',
                          objectFit: 'contain',
                          display: 'block',
                          filter: 'drop-shadow(0 2px 6px rgba(0,0,0,0.12))'
                        }}
                      />
                      <span
                        style={{
                          fontSize: '0.68rem',
                          fontWeight: 700,
                          color: '#334155',
                          marginTop: '4px',
                          textAlign: 'center',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          maxWidth: '100%'
                        }}
                      >
                        {sticker.title}
                      </span>
                    </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}

        {/* ============================================================== */}
        {/* TAB 3: GIFS CONTENT (Live Giphy + Infinite Scroll)             */}
        {/* ============================================================== */}
        {activeTab === 'gif' && (
          <>
            {/* GIF Category Chips, GIPHY badge & Custom URL Link */}
            <div
              style={{
                padding: '8px 12px',
                borderBottom: '1px solid rgba(148, 163, 184, 0.18)',
                background: 'rgba(11, 17, 32, 0.9)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '8px',
                boxSizing: 'border-box'
              }}
            >
              <div
                className="phoenix-pill-container"
                style={{
                  flex: 1,
                  minWidth: 0
                }}
              >
                {GIF_CATEGORIES.map((cat) => {
                  const isActive = activeGifCategory === cat.id && !searchQuery;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      className={`phoenix-pill-filter-chip ${isActive ? 'active' : ''}`}
                      onClick={() => {
                        setActiveGifCategory(cat.id);
                        setSearchQuery('');
                      }}
                    >
                      {cat.name}
                    </button>
                  );
                })}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                <span
                  style={{
                    fontSize: '0.58rem',
                    fontWeight: 900,
                    letterSpacing: '0.06em',
                    color: '#94a3b8',
                    textTransform: 'uppercase',
                    userSelect: 'none'
                  }}
                  title="Powered by GIPHY API"
                >
                  GIPHY
                </span>

                <button
                  type="button"
                  onClick={() => setShowCustomUrlInput(!showCustomUrlInput)}
                  style={{
                    background: showCustomUrlInput ? 'rgba(37, 99, 235, 0.28)' : 'rgba(30, 41, 59, 0.85)',
                    border: '1px solid rgba(148, 163, 184, 0.3)',
                    borderRadius: '16px',
                    padding: '3px 8px',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    color: showCustomUrlInput ? '#93c5fd' : '#e2e8f0',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    flexShrink: 0
                  }}
                  title="Paste a direct GIF link"
                >
                  <Link2 size={12} />
                  <span>Custom</span>
                </button>
              </div>
            </div>

            {/* Custom GIF Link Bar (Expandable) */}
            {showCustomUrlInput && (
              <form
                onSubmit={handleSendCustomGif}
                style={{
                  padding: '8px 10px',
                  background: 'rgba(11, 17, 32, 0.92)',
                  borderBottom: '1px solid rgba(148, 163, 184, 0.2)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                <input
                  type="url"
                  placeholder="Paste GIF URL (https://...gif)"
                  value={customGifUrl}
                  onChange={(e) => {
                    setCustomGifUrl(e.target.value);
                    setCustomUrlError(false);
                  }}
                  style={{
                    flex: 1,
                    padding: '5px 8px',
                    fontSize: '0.78rem',
                    border: customUrlError ? '1.5px solid #ef4444' : '1px solid #cbd5e1',
                    borderRadius: '6px',
                    outline: 'none'
                  }}
                />
                <button
                  type="submit"
                  style={{
                    background: '#2563eb',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '6px',
                    padding: '5px 10px',
                    fontSize: '0.74rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px'
                  }}
                >
                  <Send size={12} />
                  <span>Send</span>
                </button>
              </form>
            )}

            {/* GIF Grid Body (2 columns responsive with infinite scroll) */}
            <div
              className="phoenix-media-scroll-body"
              onScroll={handleGifScroll}
              style={{
                flex: 1,
                overflowY: 'auto',
                padding: '10px',
                boxSizing: 'border-box'
              }}
            >
              {displayGifs.length === 0 && !loadingGifs ? (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    height: '100%',
                    color: '#94a3b8',
                    gap: '8px',
                    padding: '30px 0'
                  }}
                >
                  <Film size={32} style={{ opacity: 0.5, color: '#0284c7' }} />
                  <div style={{ fontSize: '0.85rem', fontWeight: 600 }}>No GIFs match your search</div>
                  <div style={{ fontSize: '0.74rem' }}>Try searching &quot;thumbs up&quot;, &quot;cheers&quot;, or &quot;work&quot;</div>
                </div>
              ) : (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2, 1fr)',
                    gap: '8px'
                  }}
                >
                  {displayGifs.map((gif) => (
                    <div
                      key={gif.id}
                      className="phoenix-gif-card"
                      style={{ height: '110px' }}
                      onMouseEnter={() => setHoveredItem({ type: 'gif', ...gif })}
                      onMouseLeave={() => setHoveredItem(null)}
                      onClick={() => handlePickGif(gif)}
                      title={gif.title}
                    >
                      <img
                        src={gif.previewUrl || gif.url}
                        alt={gif.title}
                        loading="lazy"
                        onError={(e) => {
                          const raw = gif.previewUrl || gif.url;
                          if (raw && !e.currentTarget.dataset.retried) {
                            e.currentTarget.dataset.retried = 'true';
                            e.currentTarget.src = `/v1/upload/download?url=${encodeURIComponent(raw)}&filename=gif.gif`;
                          }
                        }}
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                          display: 'block'
                        }}
                      />
                      <div
                        style={{
                          position: 'absolute',
                          bottom: '4px',
                          left: '4px',
                          background: 'rgba(15, 23, 42, 0.7)',
                          color: '#ffffff',
                          fontSize: '0.62rem',
                          fontWeight: 800,
                          padding: '1px 5px',
                          borderRadius: '4px',
                          letterSpacing: '0.04em'
                        }}
                      >
                        GIF
                      </div>
                    </div>
                  ))}

                  {/* Infinite Scroll Loading Indicator */}
                  {loadingGifs && (
                    <div
                      style={{
                        gridColumn: 'span 2',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                        padding: '12px 0',
                        color: '#0284c7',
                        fontSize: '0.74rem',
                        fontWeight: 700
                      }}
                    >
                      <Loader2
                        size={15}
                        style={{
                          animation: 'emojiPopoverIn 0.4s ease infinite alternate'
                        }}
                      />
                      <span>Searching millions of GIFs...</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        )}

        {/* 4. Bottom Hover / Action Preview Bar */}
        <div
          style={{
            height: '40px',
            borderTop: '1px solid rgba(148, 163, 184, 0.18)',
            background: 'rgba(11, 17, 32, 0.9)',
            padding: '0 12px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            boxSizing: 'border-box'
          }}
        >
          {hoveredItem ? (
            <>
              {hoveredItem.type === 'emoji' && (
                <>
                  <span style={{ fontSize: '1.4rem', lineHeight: 1 }}>{hoveredItem.char}</span>
                  <div
                    style={{
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      color: '#1e293b',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    {hoveredItem.name}
                  </div>
                </>
              )}
              {hoveredItem.type === 'sticker' && (
                <div
                  style={{
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    color: '#7c3aed',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  <Sparkles size={14} />
                  <span>Click to send: <strong>{hoveredItem.title}</strong></span>
                </div>
              )}
              {hoveredItem.type === 'gif' && (
                <div
                  style={{
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    color: '#0284c7',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  <Film size={14} />
                  <span>Click to send: <strong>{hoveredItem.title}</strong></span>
                </div>
              )}
            </>
          ) : (
            <div
              style={{
                fontSize: '0.73rem',
                color: '#94a3b8',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <Sparkles size={13} style={{ color: '#3b82f6' }} />
              <span>
                {activeTab === 'emoji'
                  ? 'Click emoji to insert into message'
                  : activeTab === 'sticker'
                  ? 'Click any sticker to send directly'
                  : 'Click any animated GIF to send directly'}
              </span>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

