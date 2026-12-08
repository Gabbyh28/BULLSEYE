// BULLSEYE — the commentator. A scripted co-commentator that sits next to the
// caller: the caller calls the score, the commentator adds the colour. It knows
// the group's history (head-to-head records, streaks, personal bests), comes in
// four personalities, and speaks English or Hebrew.
//
// The Hebrew lines avoid gendered verbs ("זרק/זרקה") so they fit any player:
// they are built from nouns, the board, the crowd and the score instead.

export const PERSONALITIES = ['classic', 'hype', 'roast', 'dry'];

/*
 * Lines per language → personality → situation. Slots in braces:
 * {name} the player, {other} the opponent, {n} a number (score / checkout),
 * {need} what is left, {w}/{l} head-to-head wins and losses, {streak} a run length.
 */
const LINES = {
  en: {
    classic: {
      start: ['Welcome to the arena. Darts are ready, the crowd is ready. Let us play.', 'The oche is set, the board is fresh. This should be a good one.', 'Players at the line. Here we go.'],
      startRival: ['{name} and {other} have met {played} times. {lead} leads {w} to {l}.', 'History says {lead}, {w} wins to {l}. Tonight the slate is clean.'],
      startEven: ['{name} and {other}: {w} wins each. You could not split them with a knife.', 'Dead level in the head to head, {w} apiece. Something has to give tonight.'],
      startStreak: ['{lead} has won the last {streak} against {trail}. Can the run be stopped?', '{streak} in a row for {lead} in this fixture. {trail} needs an answer.'],
      low: ['A quiet visit for {name}.', 'Not the rhythm {name} was looking for.', 'Just {n}. Plenty of darts left in this one.'],
      bnb: ['Bed and breakfast for {name}. The classic twenty six.', 'Twenty six. Every player has been there.'],
      good: ['Solid scoring from {name}.', 'That keeps {name} right in it.', 'Nice and steady, {n} for {name}.'],
      ton: ['Into the hundreds for {name}. Lovely darts.', 'A ton for {name}. The arm is warm now.', 'Big visit, {n}. The board is starting to listen.'],
      ton40: ['{n}! That is serious scoring from {name}.', 'Heavy darts. {n} and the pressure moves across.', 'Treble after treble, {n} for {name}.'],
      max: ['Three in the bed. Perfection from {name}.', 'The maximum, and you could hear a pin drop before it. Superb.', 'You do not get better than that. One hundred and eighty, {name}.'],
      bust: ['Too many. {name} goes back to {need}.', 'Bust, and that will sting.', 'Over the top. Reset and go again.'],
      leave: ['{name} leaves {need}. A finish is on.', '{need} left. {name} knows the way home from there.', 'That leaves {need}, nicely set up.'],
      doubles: ['The doubles are not kind to {name} right now.', 'Three darts at the double, none of them inside. Patience.', 'Hovering on the double. It will come.'],
      checkout: ['Checked out in style. {n} for {name}.', 'Clinical. {n} on the button.', 'And {name} takes it out. Well played.'],
      bigCheckout: ['{n} checkout! That is a finish worthy of a final.', 'What a finish from {name}. {n}, all the way home.', 'Out of nowhere, a {n} finish. Brilliant.'],
      fish: ['The big fish! One hundred and seventy. That is the best finish in the game.', 'Treble, treble, bull. The big fish lands for {name}.'],
      comeback: ['From way behind, {name} is back in front. What a turnaround.', '{name} was dead and buried. Not any more.'],
      pb: ['A personal best for {name}. {n}, never higher.', 'That is {name}\'s best ever visit. {n}.'],
      first180: ['The first maximum of {name}\'s career. Remember this one.', 'A first one hundred and eighty for {name}. The crowd will not forget it.'],
      legWin: ['That is the leg to {name}.', '{name} takes the leg. Composure when it mattered.'],
      matchWin: ['Game, set and match, {name}. Take a bow.', '{name} wins it. A deserved victory.', 'And it belongs to {name}. Well played both.'],
      whitewash: ['A whitewash. {other} never got a foot in the door.', 'Total control from {name}. Not a leg dropped.'],
      streakWin: ['That makes it {streak} in a row against {other}.', '{name} keeps the streak alive. {streak} straight wins over {other}.'],
      streakEnd: ['And the streak is over. {name} finally beats {other}.', '{streak} defeats in a row, and tonight {name} breaks it.'],
    },
    hype: {
      start: ['Ladies and gentlemen, make some noise. It is game night!', 'Lights up, volume up. Let us get it on!', 'Who is ready? I am ready. Let us go!'],
      startRival: ['{name} versus {other}! {lead} leads {w} to {l} and the gloves are off!', 'Grudge match! {lead} up {w} to {l}. Tonight could change everything!'],
      startEven: ['{w} to {w}! Dead even! Tonight somebody takes the lead!', 'All square at {w} each. This is the decider!'],
      startStreak: ['{lead} has won {streak} straight against {trail}! Can anybody stop this?', '{streak} in a row! {trail}, the whole arena is waiting!'],
      low: ['Shake it off, {name}! Next one!', 'Warm-up darts, that is all. Come on!', 'Just {n}, but the night is young!'],
      bnb: ['Twenty six! Bed and breakfast, check out is at eleven!', 'Bed and breakfast for {name}! We have all stayed there!'],
      good: ['{n}! Keep it rolling, {name}!', 'Good darts! Building, building!', 'That is how you stay in the fight!'],
      ton: ['Ton! {name} is heating up!', '{n}! Somebody call the fire brigade!', 'Hundred plus! The crowd is on its feet!'],
      ton40: ['{n}! Are you kidding me?', 'Monster visit! {n} for {name}!', 'That is the stuff! {n}!'],
      max: ['ONE HUNDRED AND EIGHTY! Lose your minds!', 'Maximum! The roof just came off this place!', '{name} with the maximum! Unreal!'],
      bust: ['Whoa, too many! Back to {need}!', 'Bust! Pain! Shake it off!', 'Over! Rough one, regroup!'],
      leave: ['{need} to go! Smell the finish, {name}!', '{need} left! Take it home!', '{name} on {need}! Here we go!'],
      doubles: ['Come on, find that double!', 'So close! The double is right there!', 'The double is teasing! Keep at it!'],
      checkout: ['Checked out! {n}! Yes!', 'Boom! {n} and done!', 'Finish! {name} gets it done!'],
      bigCheckout: ['{n} CHECKOUT! Unbelievable!', 'Are you serious? {n} out! Incredible!', 'What a finish! {n}! Pandemonium!'],
      fish: ['THE BIG FISH! One seventy! This is history!', 'Treble, treble, BULL! The big fish is landed!'],
      comeback: ['The comeback is ON! {name} is back in front!', 'Never write off {name}! What a turnaround!'],
      pb: ['New personal best! {n}! Frame it!', '{name} has never scored more! {n}!'],
      first180: ['First ever one-eighty for {name}! Party time!', 'Career first maximum! Somebody get a cake!'],
      legWin: ['Leg to {name}! Let us go!', '{name} grabs the leg! Big moment!'],
      matchWin: ['{name} WINS IT! Champion of the night!', 'Victory for {name}! Take the applause!', 'It is all over and {name} is the winner!'],
      whitewash: ['Whitewash! Clean sweep for {name}!', 'Not a single leg dropped! Domination!'],
      streakWin: ['{streak} in a row over {other}! The streak goes on!', 'Again! That is {streak} straight against {other}!'],
      streakEnd: ['Streak over! {name} finally beats {other}!', 'After {streak} losses, {name} strikes back!'],
    },
    roast: {
      start: ['Right, let us see who is buying the drinks tonight.', 'Players to the oche. Lower your expectations accordingly.', 'Game on. The board has seen worse. Probably.'],
      startRival: ['{lead} leads {w} to {l}. {trail}, no pressure. Well, some pressure.', '{w} to {l} to {lead}. {trail} says tonight is different. {trail} always says that.'],
      startEven: ['{w} each. Equally good, or equally bad, we will find out.', 'Dead level at {w} each. Somebody has to start being better.'],
      startStreak: ['{lead} has won {streak} on the bounce against {trail}. {trail}, blink twice if you need help.', '{streak} in a row for {lead}. At this point {trail} is basically sponsoring them.'],
      low: ['{n}. The board will need therapy after that.', 'Just {n}. Were those darts or suggestions?', 'A gentle {n}. Very considerate of the board, {name}.'],
      bnb: ['Twenty six, bed and breakfast. Enjoy your stay, {name}.', 'Twenty six. {name} checked into the bed and breakfast again.'],
      good: ['{n}. Respectable. Do not let it go to your head, {name}.', 'Look at that, {name} found the right half of the board.', 'Decent, {name}. Suspiciously decent.'],
      ton: ['A ton from {name}. Who are you and what have you done with the real one?', '{n}! Mark the calendar.', 'Three figures. {name} will talk about this for weeks.'],
      ton40: ['{n}. Fine. That was actually good. Do not get used to me saying it.', '{n} from {name}. I am as surprised as you are.'],
      max: ['One hundred and eighty. Okay, okay, I will allow it.', 'Maximum from {name}. Somebody check the darts for magnets.', 'Even I have to clap for that one.'],
      bust: ['Bust. Maths was never {name}\'s strong subject.', 'Too many. Ambition: ten. Arithmetic: zero.', 'Bust. Back to {need}, and back to school.'],
      leave: ['{name} leaves {need}. Now let us see if the doubles were practised.', '{need} left. The hard bit, {name}. Good luck.'],
      doubles: ['The double is the thin ring, {name}. Just a reminder.', 'Three darts, three near misses, zero doubles. Classic {name}.', 'The double is not going anywhere. Unlike those darts.'],
      checkout: ['{name} checks out {n}. Finally.', 'Out on {n}. See, it was not that hard.', 'Done, {n}. And only slightly painful to watch.'],
      bigCheckout: ['A {n} checkout. Fine. I take back about half of what I said.', '{n} out! Who taught {name} that?', 'Unbelievable. Genuinely. I did not believe it.'],
      fish: ['The big fish. I have nothing. That was brilliant.', 'One seventy out. I will stop talking now. Respect.'],
      comeback: ['{name} came back from the dead. Somebody check for a pulse on {other}.', 'Comeback complete. {other} is going to hear about this one.'],
      pb: ['Personal best, {n}. The bar was low, but still, well done {name}.', 'A new best for {name}. {n}. We will never hear the end of it.'],
      first180: ['First maximum for {name}. I will be honest, I did not think I would live to see it.', 'First career one eighty. Took a while, {name}. Worth it.'],
      legWin: ['Leg to {name}. Even a broken clock.', '{name} takes the leg. Do not get comfortable.'],
      matchWin: ['{name} wins. Drinks are on {other}.', 'Winner: {name}. Loser: buying the next round.', '{name} wins it. Insufferable for the rest of the night, guaranteed.'],
      whitewash: ['A whitewash. {other}, we will not mention this again. Much.', 'Not one leg for {other}. Ouch.'],
      streakWin: ['{streak} in a row against {other}. At this point it is a hobby.', '{name} beats {other} again. That is {streak}. Somebody stage an intervention.'],
      streakEnd: ['{name} finally beats {other}! Only took {streak} attempts.', 'The streak is dead. {streak} losses later, {name} wins one.'],
    },
    dry: {
      start: ['Here we are, then.', 'Darts. Board. People. Let us see.', 'And so it begins. Again.'],
      startRival: ['{lead} leads {w} to {l}. History is a cruel thing.', '{w} to {l}. One of them remembers that more fondly.'],
      startEven: ['{w} all. Neither of them will admit that.', 'Level at {w}. Nobody is happy about it.'],
      startStreak: ['{streak} straight for {lead}. Statistics can be unkind.', '{lead}, {streak} wins running. {trail} has noticed.'],
      low: ['{n}. Well, it is a number.', 'That will not trouble the scorers much.', '{n}. Moving on.'],
      bnb: ['Twenty six. Quite traditional.', 'Bed and breakfast. Continental, I would say.'],
      good: ['{n}. Perfectly adequate.', 'Tidy enough.', '{n}. Nobody will complain.'],
      ton: ['A ton. Most agreeable.', '{n}. That will do nicely.', 'Three figures. How civilised.'],
      ton40: ['{n}. Rather good, actually.', 'Quite a lot of points, that.'],
      max: ['One hundred and eighty. I suppose that is the most one can do.', 'Maximum. Hard to argue with.', 'Well. That was all of them.'],
      bust: ['Bust. That was going so well.', 'Too many. These things happen. Mostly to {name}.', 'Back to {need}. As you were.'],
      leave: ['{need} left. Theoretically simple.', '{name} on {need}. Here is where it gets awkward.'],
      doubles: ['The double remains undisturbed.', 'Missed, missed and, for variety, missed.', 'Still no double. The ring is quite thin, in fairness.'],
      checkout: ['{n}, finished. Very neat.', 'Out on {n}. Job done.', 'That is that. {n}.'],
      bigCheckout: ['{n} out. I did not expect that, and I expect very little.', 'A {n} finish. Unusually impressive.'],
      fish: ['One hundred and seventy. That is, technically, the best one can do.', 'The big fish. Rather large, as fish go.'],
      comeback: ['{name} is ahead now. Funny old game.', 'From nowhere to in front. Classic.'],
      pb: ['A personal best, {n}. Someone will be insufferable.', '{n}, a new best. Noted.'],
      first180: ['A first one eighty for {name}. I am told this is a big deal.', 'First maximum. It only took a career.'],
      legWin: ['The leg goes to {name}. As it had to, eventually.', 'Leg, {name}.'],
      matchWin: ['{name} wins. There it is.', 'The match goes to {name}. Quietly deserved.', '{name} wins. Life goes on.'],
      whitewash: ['A whitewash. Thorough.', 'Not a leg dropped. Efficient.'],
      streakWin: ['That is {streak} against {other}. A pattern emerges.', '{streak} in a row. {other} is reconsidering things.'],
      streakEnd: ['{name} beats {other}. After {streak} tries. Patience pays.', 'Streak broken. Nobody saw that coming. Well, someone did.'],
    },
  },
  he: {
    classic: {
      start: ['ברוכים הבאים לזירה. החצים מוכנים, הקהל מוכן. מתחילים.', 'הלוח נקי, הקו מוכן. זה הולך להיות ערב טוב.', 'השחקנים על הקו. יוצאים לדרך.'],
      startRival: ['{name} ו{other} נפגשו כבר {played} פעמים. {lead} ביתרון, {w} מול {l}.', 'ההיסטוריה אומרת {lead}, {w} מול {l}. הערב הכל מתחיל מחדש.'],
      startEven: ['{name} ו{other}: {w} ניצחונות לכל צד. אי אפשר להפריד ביניהם.', 'שוויון מוחלט, {w} מול {w}. משהו חייב להישבר הערב.'],
      startStreak: ['{streak} ניצחונות רצופים ל{lead} מול {trail}. האם הרצף ייעצר?', '{streak} ברציפות ל{lead} במפגש הזה. הגיע הזמן לתשובה מ{trail}.'],
      low: ['תור שקט ל{name}.', 'עדיין לא הקצב הנכון ל{name}.', 'רק {n}. יש עוד הרבה חצים במשחק הזה.'],
      bnb: ['עשרים ושש, לינה וארוחת בוקר ל{name}. קלאסיקה.', 'עשרים ושש. כל שחקן היה שם פעם.'],
      good: ['ניקוד יציב ל{name}.', 'זה משאיר את {name} בתוך המשחק.', 'יפה ובטוח, {n} ל{name}.'],
      ton: ['מאה פלוס ל{name}. חצים יפים.', 'מאה ל{name}. היד התחממה.', 'תור גדול, {n}. הלוח מתחיל להקשיב.'],
      ton40: ['{n}! ניקוד רציני של {name}.', 'חצים כבדים. {n}, והלחץ עובר לצד השני.', 'טריפל אחרי טריפל, {n} ל{name}.'],
      max: ['שלושה במיטה. שלמות של {name}.', 'המקסימום. אי אפשר יותר מזה.', 'אין יותר טוב מזה. מאה ושמונים, {name}.'],
      bust: ['יותר מדי. חזרה ל{need} עבור {name}.', 'חריגה, וזה כואב.', 'מעבר לגבול. מתחילים שוב.'],
      leave: ['נשארו {need} ל{name}. יש סגירה.', 'נשארו {need}. מכאן יודעים את הדרך הביתה.', 'זה משאיר {need}, מסודר יפה.'],
      doubles: ['הדאבלים לא מחייכים ל{name} כרגע.', 'שלושה חצים לדאבל, אף אחד בפנים. סבלנות.', 'מסתובבים סביב הדאבל. זה יגיע.'],
      checkout: ['סגירה מרשימה. {n} ל{name}.', 'קר כמו קרח. {n} בול.', 'וסגירה ל{name}. משחק יפה.'],
      bigCheckout: ['סגירה של {n}! סגירה ששווה גמר.', 'איזו סגירה של {name}. {n}, עד הסוף.', 'משום מקום, סגירה של {n}. מבריק.'],
      fish: ['הדג הגדול! מאה שבעים. הסגירה הכי גבוהה במשחק.', 'טריפל, טריפל, בול. הדג הגדול נוחת אצל {name}.'],
      comeback: ['מפיגור גדול להובלה של {name}. איזה מהפך.', 'כולם כבר ספרו את {name} בחוץ. טעות.'],
      pb: ['שיא אישי ל{name}. {n}, אף פעם לא היה גבוה יותר.', 'זה התור הכי טוב בקריירה של {name}. {n}.'],
      first180: ['המאה ושמונים הראשון בקריירה של {name}. זוכרים את הרגע הזה.', 'מאה ושמונים ראשון ל{name}. הקהל לא ישכח.'],
      legWin: ['הלג הולך ל{name}.', 'הלג ל{name}. קור רוח ברגע הנכון.'],
      matchWin: ['המשחק ל{name}. קידה.', 'ניצחון ל{name}. ניצחון מגיע.', 'וזה של {name}. כל הכבוד לשניהם.'],
      whitewash: ['ניקוי מוחלט. ל{other} לא היה סיכוי.', 'שליטה מלאה של {name}. אף לג לא אבד.'],
      streakWin: ['זה {streak} ברציפות מול {other}.', 'הרצף ממשיך. {streak} ניצחונות רצופים מול {other}.'],
      streakEnd: ['והרצף נגמר. ניצחון סוף סוף ל{name} על {other}.', 'אחרי {streak} הפסדים ברצף, הערב זה נשבר. ניצחון ל{name}.'],
    },
    hype: {
      start: ['גבירותיי ורבותיי, תעשו רעש! זה ערב חצים!', 'אורות למעלה, ווליום למעלה. יאללה!', 'מי מוכן? אני מוכן! יוצאים!'],
      startRival: ['{name} מול {other}! {lead} ביתרון {w} מול {l} והכפפות ירדו!', 'משחק נקמה! {lead} ביתרון {w} מול {l}. הערב הכל יכול להשתנות!'],
      startEven: ['{w} מול {w}! שוויון מוחלט! הערב מישהו לוקח את ההובלה!', 'תיקו {w} לכל צד. זה משחק ההכרעה!'],
      startStreak: ['{streak} ניצחונות רצופים ל{lead} מול {trail}! מישהו יעצור את זה?', '{streak} ברצף! {trail}, כל הזירה מחכה!'],
      low: ['לנער את זה, {name}! הבא!', 'רק חימום, זה הכל. יאללה!', 'רק {n}, אבל הלילה עוד צעיר!'],
      bnb: ['עשרים ושש! לינה וארוחת בוקר, הצ׳ק אאוט באחת עשרה!', 'לינה וארוחת בוקר ל{name}! כולנו ישנו שם!'],
      good: ['{n}! ממשיכים, {name}!', 'חצים טובים! בונים, בונים!', 'ככה נשארים במאבק!'],
      ton: ['מאה! היד של {name} בוערת!', '{n}! תזמינו כבאים!', 'מאה פלוס! הקהל על הרגליים!'],
      ton40: ['{n}! אתם צוחקים עליי?', 'תור מפלצתי! {n} ל{name}!', 'זה הדבר האמיתי! {n}!'],
      max: ['מאה ושמונים!!! תשתגעו!', 'מקסימום! הגג עף מהמקום!', '{name} עם המקסימום! לא נורמלי!'],
      bust: ['וואו, יותר מדי! חוזרים ל{need}!', 'חריגה! כואב! לנער ולהמשיך!', 'עברנו! קשה, מתארגנים!'],
      leave: ['עוד {need}! מריחים את הסגירה, {name}!', 'נשארו {need}! להביא את זה הביתה!', '{name} על {need}! הנה זה בא!'],
      doubles: ['יאללה, למצוא את הדאבל!', 'כל כך קרוב! הדאבל ממש שם!', 'הדאבל מתגרה! להמשיך!'],
      checkout: ['סגירה! {n}! כן!', 'בום! {n} וסיימנו!', 'סגירה! זה של {name}!'],
      bigCheckout: ['סגירה של {n}! לא ייאמן!', 'ברצינות? {n} בחוץ! מדהים!', 'איזו סגירה! {n}! טירוף!'],
      fish: ['הדג הגדול! מאה שבעים! זו היסטוריה!', 'טריפל, טריפל, בול! הדג הגדול נתפס!'],
      comeback: ['המהפך כאן! {name} שוב בהובלה!', 'לעולם לא לספור את {name} בחוץ! איזה מהפך!'],
      pb: ['שיא אישי חדש! {n}! למסגר!', 'אף פעם לא היה ל{name} תור כזה! {n}!'],
      first180: ['מאה ושמונים ראשון אי פעם ל{name}! מסיבה!', 'מקסימום ראשון בקריירה! מישהו להביא עוגה!'],
      legWin: ['הלג ל{name}! יאללה!', 'עוד לג בכיס של {name}! רגע גדול!'],
      matchWin: ['ניצחון ל{name}! אלוף הערב!', 'כל הכבוד {name}! תנו כפיים!', 'נגמר, והמנצח הוא {name}!'],
      whitewash: ['ניקוי! סוויפ מושלם ל{name}!', 'אף לג לא אבד! שליטה מוחלטת!'],
      streakWin: ['{streak} ברצף מול {other}! הרצף ממשיך!', 'שוב! זה {streak} ברציפות מול {other}!'],
      streakEnd: ['הרצף נשבר! ניצחון סוף סוף ל{name} על {other}!', 'אחרי {streak} הפסדים, סוף סוף ניצחון ל{name}!'],
    },
    roast: {
      start: ['טוב, בואו נראה מי מזמין את השתייה הערב.', 'השחקנים על הקו. תורידו ציפיות בהתאם.', 'המשחק מתחיל. הלוח ראה גרוע מזה. כנראה.'],
      startRival: ['{lead} ביתרון {w} מול {l}. {trail}, בלי לחץ. טוב, קצת לחץ.', '{w} מול {l} ל{lead}. לפי {trail} הערב זה שונה. כל פעם אותו סיפור.'],
      startEven: ['{w} לכל צד. טובים באותה מידה, או גרועים באותה מידה. נגלה.', 'שוויון {w} מול {w}. מישהו צריך להתחיל להיות טוב יותר.'],
      startStreak: ['{streak} ניצחונות רצופים ל{lead} מול {trail}. {trail}, למצמץ פעמיים אם צריך עזרה.', '{streak} ברצף ל{lead}. בשלב הזה זו כבר חסות של {trail}.'],
      low: ['{n}. הלוח יצטרך טיפול אחרי זה.', 'רק {n}. אלה היו חצים או הצעות?', '{n} עדין. מאוד מתחשב בלוח, {name}.'],
      bnb: ['עשרים ושש, לינה וארוחת בוקר. שהייה נעימה, {name}.', 'עשרים ושש. שוב צ׳ק אין במלון ל{name}.'],
      good: ['{n}. מכובד. שזה לא יעלה לראש, {name}.', 'תראו את זה, סוף סוף הצד הנכון של הלוח, {name}.', 'לא רע, {name}. חשוד שזה לא רע.'],
      ton: ['מאה של {name}? מישהו החליף שחקנים?', '{n}! לסמן ביומן.', 'שלוש ספרות. על זה נשמע מ{name} שבועות.'],
      ton40: ['{n}. בסדר. זה היה טוב באמת. שלא תתרגלו שאני אומר את זה.', '{n} של {name}. אני מופתע כמוכם.'],
      max: ['מאה ושמונים. טוב, טוב, אני מאשר.', 'מקסימום ל{name}. מישהו לבדוק אם יש מגנטים בחצים.', 'גם אני חייב למחוא כפיים על זה.'],
      bust: ['חריגה. חשבון אף פעם לא היה הצד החזק של {name}.', 'יותר מדי. שאפתנות: עשר. חשבון: אפס.', 'חריגה. חוזרים ל{need}, וחוזרים לבית הספר.'],
      leave: ['נשארו {need} ל{name}. עכשיו נראה אם היה אימון על דאבלים.', 'נשארו {need}. החלק הקשה, {name}. בהצלחה.'],
      doubles: ['הדאבל זה הטבעת הדקה, {name}. רק תזכורת.', 'שלושה חצים, שלוש החטאות, אפס דאבלים. קלאסיקה של {name}.', 'הדאבל לא הולך לשום מקום. בניגוד לחצים האלה.'],
      checkout: ['סגירה על {n} ל{name}. סוף סוף.', 'סגירה על {n}. רואים? זה לא היה כל כך קשה.', 'סיימנו, {n}. ורק קצת כאב לראות.'],
      bigCheckout: ['סגירה של {n}. בסדר. אני חוזר בי מחצי ממה שאמרתי.', '{n} בחוץ! מי לימד את {name} את זה?', 'לא ייאמן. ממש. לא האמנתי.'],
      fish: ['הדג הגדול. אין לי מה להגיד. זה היה מבריק.', 'מאה שבעים בחוץ. אני שותק עכשיו. כבוד.'],
      comeback: ['תחיית המתים של {name}. מישהו לבדוק דופק ל{other}.', 'המהפך הושלם. על זה עוד נדבר עם {other}.'],
      pb: ['שיא אישי, {n}. הרף היה נמוך, אבל בכל זאת, כל הכבוד {name}.', 'שיא חדש ל{name}. {n}. לא נשמע על שום דבר אחר הערב.'],
      first180: ['מקסימום ראשון ל{name}. בכנות, לא חשבתי שאחיה לראות את זה.', 'מאה ושמונים ראשון בקריירה. זה לקח זמן, {name}. היה שווה.'],
      legWin: ['הלג ל{name}. גם שעון מקולקל צודק פעמיים ביום.', 'הלג ל{name}. אל תתרגלו.'],
      matchWin: ['ניצחון ל{name}. השתייה על {other}.', 'מנצח: {name}. מפסיד: מזמין את הסיבוב הבא.', 'ניצחון ל{name}. מכאן ועד סוף הערב, רק נאומי ניצחון.'],
      whitewash: ['ניקוי מוחלט. {other}, לא נזכיר את זה שוב. הרבה.', 'אף לג ל{other}. אאוץ׳.'],
      streakWin: ['{streak} ברצף מול {other}. בשלב הזה זה כבר תחביב.', 'שוב {name} על {other}. זה {streak}. מישהו לעשות התערבות.'],
      streakEnd: ['ניצחון סוף סוף ל{name} על {other}! לקח רק {streak} ניסיונות.', 'הרצף מת. אחרי {streak} הפסדים, ניצחון אחד ל{name}.'],
    },
    dry: {
      start: ['נו, הנה אנחנו.', 'חצים. לוח. אנשים. נראה.', 'וזה מתחיל. שוב.'],
      startRival: ['{lead} ביתרון {w} מול {l}. ההיסטוריה יכולה להיות אכזרית.', '{w} מול {l}. אחד מהם זוכר את זה בחיבה רבה יותר.'],
      startEven: ['{w} לכל צד. אף אחד מהם לא יודה בזה.', 'שוויון ב{w}. אף אחד לא מרוצה.'],
      startStreak: ['{streak} ברציפות ל{lead}. סטטיסטיקה יכולה להיות לא נחמדה.', '{lead}, {streak} ניצחונות רצופים. ל{trail} זה לא נעלם.'],
      low: ['{n}. ובכן, זה מספר.', 'זה לא יעסיק את רושם הנקודות יותר מדי.', '{n}. ממשיכים.'],
      bnb: ['עשרים ושש. מסורתי למדי.', 'לינה וארוחת בוקר. קונטיננטלית, הייתי אומר.'],
      good: ['{n}. מספק לחלוטין.', 'מסודר מספיק.', '{n}. אף אחד לא יתלונן.'],
      ton: ['מאה. נעים מאוד.', '{n}. זה יעשה את העבודה.', 'שלוש ספרות. כמה תרבותי.'],
      ton40: ['{n}. די טוב, בעצם.', 'די הרבה נקודות, זה.'],
      max: ['מאה ושמונים. אני מניח שזה המקסימום שאפשר.', 'מקסימום. קשה להתווכח עם זה.', 'ובכן. זה היה כולם.'],
      bust: ['חריגה. וזה הלך כל כך טוב.', 'יותר מדי. דברים כאלה קורים. בעיקר ל{name}.', 'חוזרים ל{need}. כמו שהיה.'],
      leave: ['נשארו {need}. בתיאוריה, פשוט.', '{name} על {need}. כאן זה נהיה מביך.'],
      doubles: ['הדאבל נשאר בלי הפרעה.', 'החטאה, החטאה, ולשם הגיוון, החטאה.', 'עדיין אין דאבל. הטבעת די דקה, בהגינות.'],
      checkout: ['{n}, נסגר. מסודר מאוד.', 'סגירה על {n}. העבודה נעשתה.', 'זהו זה. {n}.'],
      bigCheckout: ['{n} בחוץ. לא ציפיתי לזה, ואני מצפה למעט מאוד.', 'סגירה של {n}. מרשים באופן חריג.'],
      fish: ['מאה שבעים. זה, טכנית, הכי טוב שאפשר.', 'הדג הגדול. די גדול, יחסית לדגים.'],
      comeback: ['ההובלה עכשיו אצל {name}. משחק מצחיק.', 'מאפס להובלה. קלאסי.'],
      pb: ['שיא אישי, {n}. מישהו יהיה בלתי נסבל.', '{n}, שיא חדש. נרשם.'],
      first180: ['מאה ושמונים ראשון ל{name}. אומרים לי שזה עניין גדול.', 'מקסימום ראשון. לקח רק קריירה שלמה.'],
      legWin: ['הלג הולך ל{name}. כמו שהיה צריך, בסוף.', 'לג, {name}.'],
      matchWin: ['ניצחון ל{name}. הנה זה.', 'המשחק ל{name}. ניצחון שקט ומגיע.', 'ניצחון ל{name}. החיים ממשיכים.'],
      whitewash: ['ניקוי מוחלט. יסודי.', 'אף לג לא אבד. יעיל.'],
      streakWin: ['זה {streak} מול {other}. מתגלה דפוס.', '{streak} ברצף. אצל {other} יש חשבון נפש.'],
      streakEnd: ['ניצחון ל{name} על {other}. אחרי {streak} ניסיונות. הסבלנות משתלמת.', 'הרצף נשבר. אף אחד לא ראה את זה בא. טוב, מישהו ראה.'],
    },
  },
};

const recent = [];

/** Fill a line's slots. Numbers are wrapped in LTR isolates so Hebrew lines read correctly. */
function fill(line, vars, he) {
  return line.replace(/\{(\w+)\}/g, (_, k, at) => {
    const v = vars[k];
    if (v == null) return '';
    if (he && typeof v === 'number') return `⁦${v}⁩`;
    // a Hebrew prefix letter (ל, ו, מ, ב, ש, ה) before a name in Latin letters takes a hyphen: ל-Dan
    const prefixed = he && /(^|\s)[לומבשה]$/.test(line.slice(0, at)) && !/^[֐-׿]/.test(String(v));
    return prefixed ? `-${v}` : String(v);
  });
}

/**
 * A line for a situation, or null. Avoids repeating any of the last dozen lines,
 * and lines whose slots this situation cannot fill.
 */
export function line(situation, vars = {}, { lang = 'en', personality = 'classic', rand = Math.random } = {}) {
  const he = lang === 'he';
  const pool = LINES[he ? 'he' : 'en'][PERSONALITIES.includes(personality) ? personality : 'classic'][situation];
  if (!pool?.length) return null;
  const usable = pool.filter((l) => [...l.matchAll(/\{(\w+)\}/g)].every(([, k]) => vars[k] != null));
  if (!usable.length) return null;
  const fresh = usable.filter((l) => !recent.includes(l));
  const pick = (fresh.length ? fresh : usable)[Math.floor(rand() * (fresh.length ? fresh : usable).length)];
  recent.push(pick);
  if (recent.length > 12) recent.shift();
  return fill(pick, vars, he);
}

/** Every situation the commentator knows, for tests. */
export const SITUATIONS = Object.keys(LINES.en.classic);
export const _lines = LINES;

/**
 * Decide what to say about a finished turn. Returns { situation, vars, big } or null.
 * `big` moments are always spoken; ordinary turns only some of the time.
 *  turn: the engine's turn record; ctx: { name, x01, best (lifetime best turn),
 *  t180 (lifetime 180s), behindBy (how far behind before this turn), aheadNow,
 *  dartsAtDouble (this turn, missed), need (left after the turn), finishable }
 */
export function turnMoment(turn, ctx) {
  const n = turn.counted;
  const v = { name: ctx.name, n, need: ctx.need };
  if (turn.bust) return { situation: 'bust', vars: v, big: false };
  if (!ctx.x01) return null;
  if (n === 180) return { situation: ctx.t180 === 0 ? 'first180' : 'max', vars: v, big: true };
  if (ctx.best != null && n > ctx.best && n >= 60 && ctx.turns > 8) return { situation: 'pb', vars: v, big: true };
  if (ctx.behindBy >= 100 && ctx.aheadNow) return { situation: 'comeback', vars: v, big: true };
  if (ctx.dartsAtDouble >= 3) return { situation: 'doubles', vars: v, big: false };
  if (n >= 140) return { situation: 'ton40', vars: v, big: true };
  if (n >= 100) return { situation: 'ton', vars: v, big: false };
  if (n === 26) return { situation: 'bnb', vars: v, big: false };
  if (ctx.finishable && ctx.need <= 100 && ctx.need > 1) return { situation: 'leave', vars: v, big: false };
  if (n >= 60) return { situation: 'good', vars: v, big: false };
  if (n < 30) return { situation: 'low', vars: v, big: false };
  return null;
}

/** The checkout line: the big fish, a big finish, or a normal one. */
export function checkoutMoment(n, name) {
  return { situation: n === 170 ? 'fish' : n >= 100 ? 'bigCheckout' : 'checkout', vars: { name, n }, big: true };
}

/**
 * How a two-player match opens, from the head-to-head record:
 *  r = rivalry(a, b) → { played, a, b, streak, streakA }.
 */
export function startMoment(a, b, r) {
  if (!b || !r?.played) return { situation: 'start', vars: {} };
  const lead = r.a > r.b ? a : b;
  const trail = lead === a ? b : a;
  const w = Math.max(r.a, r.b);
  const l = Math.min(r.a, r.b);
  if (r.streak >= 3) {
    const sLead = r.streakA ? a : b;
    return { situation: 'startStreak', vars: { name: a, other: b, lead: sLead, trail: sLead === a ? b : a, streak: r.streak } };
  }
  if (r.a === r.b) return { situation: 'startEven', vars: { name: a, other: b, w: r.a } };
  return { situation: 'startRival', vars: { name: a, other: b, lead, trail, w, l, played: r.played } };
}

/**
 * How a match ends, for two players: a broken or extended streak, a whitewash, or a plain win.
 *  before = rivalry(winner, loser) from before this match.
 */
export function endMoment(winner, loser, before, { whitewash = false } = {}) {
  const vars = { name: winner, other: loser };
  if (before?.played && before.streakA === false && before.streak >= 3) return { situation: 'streakEnd', vars: { ...vars, streak: before.streak } };
  if (before?.played && before.streakA === true && before.streak >= 2) return { situation: 'streakWin', vars: { ...vars, streak: before.streak + 1 } };
  if (whitewash && loser) return { situation: 'whitewash', vars };
  return { situation: 'matchWin', vars };
}
