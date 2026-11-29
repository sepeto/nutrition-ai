// «Cómo se hace» de los ejercicios de fuerza del catálogo: tres pasos cortos por ejercicio (postura, movimiento y dónde
// se nota o qué evitar), por nombre exacto. `exercises.ts` los une a cada ejercicio. Los que ya tienen animación propia
// no están aquí: sus claves viven con la animación, en la web.
// Hay test que exige que TODO ejercicio de fuerza (no solo los de músculos con partes) tenga pasos o animación.

export const HOW_TO: Record<string, string[]> = {
  // ── Pecho: parte superior (las fibras que bajan de la clavícula) ──
  'Press inclinado con mancuernas': [
    'Banco inclinado unos 30°; mancuernas a los lados del pecho, con los codos algo por debajo de los hombros.',
    'Empuja hacia arriba y un poco hacia atrás hasta casi estirar los brazos, y baja controlando.',
    'Se nota arriba, bajo la clavícula. Si el banco está muy vertical, trabaja el hombro en vez del pecho.'],
  'Press inclinado con barra': [
    'Banco inclinado unos 30°, agarre algo más ancho que los hombros y omóplatos juntos contra el banco.',
    'Baja la barra a la parte alta del pecho, cerca de la clavícula, y empuja recto hacia arriba.',
    'Los pies firmes y la espalda apoyada: sin despegar los glúteos del banco.'],
  'Flexiones con pies elevados': [
    'Pies sobre una silla o un banco, manos en el suelo algo más abiertas que los hombros.',
    'Baja el pecho hacia el suelo con el cuerpo en línea y empuja.',
    'Cuanto más altos los pies, más trabaja la parte de arriba del pecho (y los hombros). No hundas la cadera.'],
  'Aperturas inclinadas con mancuernas': [
    'Banco inclinado unos 30°, mancuernas arriba con los codos un poco doblados.',
    'Abre los brazos en arco hasta notar el estiramiento arriba del pecho y ciérralos como en un abrazo.',
    'Poco peso y despacio: el codo no cambia de ángulo.'],
  'Cruce de poleas de abajo arriba': [
    'Poleas abajo del todo, un asa en cada mano y un paso adelante.',
    'Sube las manos en arco hasta juntarlas delante de la cara, con los codos un poco doblados.',
    'Aprieta un segundo arriba: es el gesto que más encoge las fibras de la clavícula.'],
  // ── Pecho: parte media ──
  'Aperturas con mancuernas': [
    'Tumbado en banco plano, mancuernas arriba con las palmas enfrentadas y los codos un poco doblados.',
    'Abre los brazos en arco hasta la altura del pecho y ciérralos como en un abrazo.',
    'No bajes más allá de la línea de los hombros. Se nota en el centro del pecho.'],
  'Cruce de poleas': [
    'Poleas a la altura de los hombros, un asa en cada mano y un paso adelante.',
    'Junta las manos delante del pecho en arco, con los codos un poco doblados.',
    'Aprieta un segundo al juntar y vuelve despacio, sin que los hombros se vayan adelante.'],
  // ── Pecho: parte inferior (las fibras que suben de las costillas) ──
  Fondos: [
    'En paralelas (o entre dos sillas firmes), brazos estirados y cuerpo algo inclinado hacia delante.',
    'Baja doblando los codos hasta que el hombro quede a la altura del codo y empuja.',
    'Inclinado adelante trabaja el pecho de abajo; muy vertical, el tríceps. Si molesta el hombro, baja menos.'],
  'Flexiones con manos elevadas': [
    'Manos sobre un banco o una silla firme, pies en el suelo y cuerpo en línea.',
    'Baja el pecho hacia el borde y empuja.',
    'Es más fácil que la flexión normal y carga la parte de abajo del pecho. Codos a unos 45° del tronco.'],
  'Press declinado con mancuernas': [
    'Banco declinado (cabeza más baja que la cadera) y pies sujetos; mancuernas a los lados del pecho.',
    'Empuja hacia arriba hasta casi estirar los brazos y baja controlando hacia la parte baja del pecho.',
    'Sin banco declinado: haz un puente de glúteo en el suelo y empuja desde ahí.'],
  'Cruce de poleas de arriba abajo': [
    'Poleas arriba del todo, un asa en cada mano, un paso adelante y el tronco algo inclinado.',
    'Baja las manos en arco hasta juntarlas delante de la cadera.',
    'Aprieta abajo un segundo: se nota en el borde inferior del pecho.'],
  // ── Hombros: delante ──
  'Press militar con barra': [
    'De pie, barra apoyada en la parte alta del pecho, agarre algo más ancho que los hombros.',
    'Empuja recto hacia arriba apartando un poco la cabeza y termina con la barra sobre la coronilla.',
    'Glúteos y abdomen apretados: sin arquear la zona lumbar.'],
  'Elevaciones frontales': [
    'De pie, una mancuerna en cada mano delante de los muslos.',
    'Sube los brazos estirados al frente hasta la altura de los hombros y baja despacio.',
    'Sin balancear el cuerpo. Se nota en la cara de delante del hombro.'],
  'Press Arnold': [
    'Sentado, mancuernas delante de la cara con las palmas mirándote.',
    'Sube girando las muñecas hasta acabar con las palmas al frente y los brazos casi estirados.',
    'Baja deshaciendo el giro. Trabaja delante y lado del hombro en un mismo gesto.'],
  'Flexiones en pica': [
    'Manos y pies en el suelo, cadera alta: el cuerpo dibuja una V invertida.',
    'Dobla los codos y lleva la coronilla hacia el suelo, entre las manos; empuja para volver.',
    'Cuanto más cerca estén los pies de las manos, más trabaja el hombro.'],
  // ── Hombros: lado ──
  'Elevaciones laterales': [
    'De pie, mancuernas a los lados y codos un poco doblados.',
    'Separa los brazos hasta la altura de los hombros, como si vertieras una jarra, y baja despacio.',
    'Poco peso y sin encoger los hombros hacia las orejas: debe notarse en el lado del hombro.'],
  'Elevaciones laterales en polea': [
    'De lado a una polea baja, coge el asa con la mano más alejada, cruzándola por delante.',
    'Separa el brazo hasta la altura del hombro y vuelve despacio.',
    'La polea tira durante todo el recorrido: no dejes que te gane la bajada.'],
  'Elevaciones laterales con banda': [
    'Pisa la banda con los dos pies y coge un extremo en cada mano.',
    'Separa los brazos hasta la altura de los hombros y baja controlando.',
    'Si cuesta llegar arriba, pisa la banda más cerca del centro para que tire menos.'],
  'Elevaciones laterales con botellas de agua': [
    'De pie, una botella llena (1-2 litros) en cada mano, a los lados.',
    'Separa los brazos hasta la altura de los hombros, con los codos un poco doblados, y baja en tres segundos.',
    'Con poco peso, la bajada lenta es lo que hace el trabajo. Hombros lejos de las orejas.'],
  // ── Hombros: detrás ──
  'Pájaros con mancuernas': [
    'De pie, inclina el tronco casi paralelo al suelo con la espalda recta; mancuernas colgando.',
    'Abre los brazos hacia los lados hasta la altura de la espalda, con los codos un poco doblados.',
    'Sin impulso ni levantar el tronco. Se nota detrás del hombro, no en el cuello.'],
  'Pájaros tumbado boca abajo': [
    'Tumbado boca abajo, brazos en cruz y frente apoyada.',
    'Levanta los brazos del suelo con los pulgares hacia arriba, juntando los omóplatos.',
    'Aguanta un segundo arriba. Sin peso ya trabaja: el cuello sigue relajado.'],
  'Face pull (tirón a la cara)': [
    'Polea a la altura de la cara con cuerda; agárrala con los pulgares hacia ti.',
    'Tira hacia la cara abriendo los codos a los lados, hasta que las manos queden junto a las orejas.',
    'Codos altos y hombros bajos. Se nota detrás del hombro y entre los omóplatos.'],
  'Pájaros en máquina': [
    'Sentado de cara al respaldo de la máquina de aperturas, agarres a la altura de los hombros.',
    'Abre los brazos hacia atrás en arco, con los codos un poco doblados.',
    'Sin despegar el pecho del respaldo; vuelve despacio.'],
  'Separar la banda con los brazos estirados': [
    'De pie, banda cogida con las dos manos al frente, a la altura del pecho.',
    'Sepárala abriendo los brazos en cruz hasta que toque el pecho.',
    'Brazos estirados y hombros bajos. Vale también como calentamiento antes de empujar.'],
  // ── Glúteo mayor ──
  'Puente de glúteo': [
    'Tumbado boca arriba, rodillas dobladas y pies apoyados al ancho de la cadera.',
    'Sube la cadera apretando los glúteos hasta alinear rodillas, cadera y hombros.',
    'Empuja con los talones y no arquees la zona lumbar: debe notarse en la nalga, no en la espalda.'],
  'Puente de glúteo a una pierna': [
    'Como el puente de glúteo, pero con una pierna estirada en el aire.',
    'Sube la cadera empujando con el talón apoyado, sin que la pelvis se caiga hacia un lado.',
    'Al sujetar la pelvis trabaja también el glúteo medio. Cambia de pierna.'],
  'Hip thrust': [
    'Espalda alta apoyada en un banco, barra sobre la cadera (con almohadilla) y pies apoyados.',
    'Sube la cadera hasta que el tronco quede paralelo al suelo y aprieta los glúteos arriba.',
    'Barbilla metida y costillas abajo: arriba las espinillas quedan verticales.'],
  'Patada de glúteo': [
    'A cuatro apoyos, manos bajo los hombros y rodillas bajo la cadera.',
    'Lleva una pierna atrás y arriba con la rodilla doblada, empujando el talón hacia el techo.',
    'La espalda no se arquea ni gira la cadera: sube solo hasta donde el glúteo aguante.'],
  'Peso muerto con mancuernas': [
    'De pie, mancuernas delante de los muslos y rodillas un poco dobladas.',
    'Lleva la cadera atrás y baja las mancuernas pegadas a las piernas con la espalda recta.',
    'Sube apretando los glúteos. Se nota detrás del muslo y en la nalga, no en la zona lumbar.'],
  'Peso muerto con barra': [
    'Pies bajo la barra al ancho de la cadera, agarre por fuera de las piernas y espalda recta.',
    'Empuja el suelo con las piernas y sube la barra pegada al cuerpo hasta quedar erguido.',
    'Baja llevando la cadera atrás. La espalda no se redondea en ningún momento.'],
  'Prensa de piernas': [
    'Espalda y cadera pegadas al asiento, pies en la plataforma al ancho de los hombros.',
    'Baja doblando las rodillas hasta unos 90° y empuja sin llegar a bloquearlas.',
    'Con los pies más altos en la plataforma trabaja más el glúteo; más bajos, el cuádriceps.'],
  // ── Glúteo medio ──
  'Abducción de cadera tumbado': [
    'Tumbado de lado, piernas estiradas una sobre otra y cadera perpendicular al suelo.',
    'Sube la pierna de arriba unos 40 cm, con la punta del pie mirando al frente, y baja despacio.',
    'Sin echar la cadera atrás. Se nota en el lateral de la cadera.'],
  'Almeja con banda': [
    'Tumbado de lado, rodillas dobladas y pies juntos, con una banda por encima de las rodillas.',
    'Abre la rodilla de arriba sin separar los pies, como una almeja.',
    'La cadera no rueda hacia atrás: el movimiento es pequeño.'],
  'Pasos laterales con banda': [
    'Banda por encima de las rodillas (o en los tobillos), rodillas algo dobladas y cadera atrás.',
    'Da pasos cortos hacia un lado sin dejar que la banda se afloje.',
    'Las rodillas no se meten hacia dentro. Mismos pasos de vuelta.'],
  'Máquina de abductores': [
    'Sentado con la espalda apoyada y las almohadillas por fuera de las rodillas.',
    'Separa las piernas todo lo que puedas y vuelve despacio.',
    'Inclinando un poco el tronco adelante se nota más arriba, en el glúteo medio.'],
  'Abducción de cadera de pie en polea': [
    'De lado a una polea baja, con la tobillera en la pierna de fuera y una mano en el poste.',
    'Separa esa pierna hacia el lado, con la punta del pie al frente, y vuelve despacio.',
    'El tronco no se inclina: trabaja también la cadera de la pierna de apoyo.'],
  // ── Glúteo menor ──
  'Abducción tumbado con la punta del pie hacia dentro': [
    'Tumbado de lado, pierna de arriba estirada y un poco adelantada, con la punta del pie hacia el suelo.',
    'Sube la pierna sin perder ese giro hacia dentro y baja despacio.',
    'El giro es lo que lleva el trabajo al glúteo menor, en la parte de delante de la cadera.'],
  'Rotación interna de cadera con banda': [
    'Sentado en un banco con una banda en el tobillo, sujeta al lado contrario, y la rodilla a 90°.',
    'Sin mover el muslo, lleva el pie hacia fuera (la cadera gira hacia dentro) y vuelve despacio.',
    'Movimiento corto y con poca tensión: es un músculo pequeño.'],
  'Almeja invertida': [
    'Tumbado de lado, rodillas dobladas y juntas.',
    'Sin separar las rodillas, sube el pie de arriba hacia el techo y bájalo despacio.',
    'La cadera gira hacia dentro: se nota en el lateral, más adelante que en la almeja normal.'],
  // ── Abdominales: parte superior (del esternón al ombligo) ──
  Abdominales: [
    'Tumbado boca arriba, rodillas dobladas y manos en las sienes o cruzadas en el pecho.',
    'Despega los omóplatos enrollando el tronco, llevando las costillas hacia la cadera, y baja despacio.',
    'Recorrido corto y sin tirar del cuello: la zona lumbar sigue en el suelo.'],
  'Abdominales con peso en el pecho': [
    'Como los abdominales normales, sujetando una mancuerna o un disco contra el pecho.',
    'Enrolla el tronco hasta despegar los omóplatos y baja en dos o tres segundos.',
    'Sube el peso solo si puedes hacerlo sin tirones.'],
  'Crunch en polea': [
    'De rodillas frente a una polea alta, con la cuerda sujeta a los lados de la cabeza.',
    'Enrolla el tronco llevando los codos hacia las rodillas; la cadera no se mueve.',
    'No es sentarse sobre los talones: lo que se dobla es la columna.'],
  // ── Abdominales: parte inferior (del ombligo al pubis) ──
  'Elevaciones de piernas': [
    'Tumbado boca arriba, manos a los lados o bajo los glúteos y piernas estiradas.',
    'Sube las piernas hasta la vertical y bájalas despacio sin tocar el suelo.',
    'La zona lumbar no se despega: si se arquea, dobla las rodillas o baja menos.'],
  'Crunch inverso': [
    'Tumbado boca arriba, rodillas dobladas a 90° sobre la cadera.',
    'Lleva las rodillas hacia el pecho despegando la pelvis del suelo y baja despacio.',
    'Es la pelvis la que sube hacia las costillas: sin impulso de piernas.'],
  'Elevación de piernas colgado': [
    'Colgado de una barra, hombros activos y cuerpo quieto.',
    'Sube las rodillas hacia el pecho enrollando la pelvis al final, y baja controlando.',
    'Sin balanceo. Con las piernas estiradas es mucho más difícil.'],
  // ── Abdominales: oblicuos (los costados, con fibras en diagonal) ──
  'Giros rusos': [
    'Sentado con el tronco inclinado atrás, rodillas dobladas y talones apoyados (o en el aire).',
    'Gira el tronco a un lado y al otro llevando las manos junto a la cadera.',
    'Giran los hombros, no solo los brazos; la espalda, larga.'],
  'Abdominales en bicicleta': [
    'Tumbado boca arriba, manos en las sienes y piernas en el aire.',
    'Lleva un codo hacia la rodilla contraria mientras estiras la otra pierna, y alterna.',
    'Despacio: lo que cuenta es el giro del tronco, no la velocidad.'],
  'Leñador en polea': [
    'De lado a una polea alta, asa cogida con las dos manos y brazos casi estirados.',
    'Tira en diagonal hacia la cadera contraria girando el tronco, y vuelve despacio.',
    'Los pies pivotan; los brazos solo acompañan al giro.'],
  // ── Trapecio: parte superior (del cuello a la clavícula y la punta del hombro) ──
  'Encogimientos de hombros con mancuernas': [
    'De pie, una mancuerna en cada mano y brazos estirados.',
    'Sube los hombros hacia las orejas, aguanta un segundo y baja despacio.',
    'Recto arriba y abajo, sin girar los hombros ni doblar los codos.'],
  'Encogimientos de hombros con barra': [
    'De pie, barra delante de los muslos con agarre al ancho de los hombros.',
    'Sube los hombros hacia las orejas, aguanta un segundo y baja despacio.',
    'La cabeza no se adelanta y los codos siguen estirados.'],
  'Encogimientos de hombros con una mochila cargada': [
    'De pie, una mochila con peso en cada mano (o una sola, cambiando de lado).',
    'Sube los hombros hacia las orejas, aguanta dos segundos y baja despacio.',
    'Con poco peso, alarga la pausa arriba.'],
  // ── Trapecio: parte media (fibras horizontales, de la columna al hombro) ──
  'Elevación en T tumbado boca abajo': [
    'Tumbado boca abajo, brazos en cruz y pulgares hacia el techo.',
    'Levanta los brazos juntando los omóplatos y aguanta un segundo.',
    'Con los pulgares arriba trabaja el trapecio medio; con las palmas abajo, más el hombro.'],
  'Remo en polea': [
    'Sentado frente a la polea baja, pies apoyados, espalda recta y brazos estirados.',
    'Tira del agarre hacia el ombligo llevando los codos atrás y juntando los omóplatos.',
    'El tronco casi no se mueve; vuelve despacio dejando que los omóplatos se separen.'],
  'Remo con banda con los codos abiertos': [
    'Banda sujeta a la altura del pecho, un extremo en cada mano y brazos estirados.',
    'Tira llevando los codos hacia atrás y abiertos, a la altura de los hombros.',
    'Junta los omóplatos al final y vuelve despacio.'],
  // ── Trapecio: parte inferior (fibras que suben desde media espalda al omóplato) ──
  'Elevación en Y tumbado boca abajo': [
    'Tumbado boca abajo, brazos estirados hacia delante y abiertos en Y, pulgares arriba.',
    'Levanta los brazos unos centímetros llevando los omóplatos abajo y atrás.',
    'Es el gesto que más activa el trapecio inferior. Sin peso basta; no subas los hombros a las orejas.'],
  'Deslizamiento de brazos en la pared': [
    'De espaldas a una pared, con la cabeza, la espalda y los brazos en W apoyados en ella.',
    'Desliza los brazos hacia arriba hasta formar una Y sin que se despeguen, y baja.',
    'Costillas abajo: la zona lumbar no se arquea.'],
  'Elevación en Y en polea': [
    'De frente a dos poleas bajas, cada asa en la mano contraria (cables cruzados).',
    'Sube los brazos estirados en Y hasta por encima de la cabeza.',
    'Omóplatos abajo durante todo el gesto; vuelve despacio.'],

  // ── El resto de músculos (sin partes): todo ejercicio de fuerza del catálogo explica cómo se hace ──
  // Antebrazos
  'Curl de muñeca con mancuernas': [
    'Sentado, antebrazos apoyados en los muslos con las palmas hacia arriba y las muñecas fuera de la rodilla.',
    'Deja bajar las mancuernas abriendo un poco los dedos y súbelas doblando solo la muñeca.',
    'Se nota en la cara interna del antebrazo. Poco peso: el antebrazo no se despega del muslo.'],
  'Curl de muñeca inverso con mancuernas': [
    'Sentado, antebrazos apoyados en los muslos con las palmas hacia abajo.',
    'Sube el dorso de la mano hacia ti doblando solo la muñeca y baja despacio.',
    'Se nota en la cara de fuera del antebrazo. Pide menos peso que el curl de muñeca normal.'],
  'Curl de muñeca con barra': [
    'Sentado, antebrazos apoyados en los muslos o en un banco, barra cogida con las palmas hacia arriba.',
    'Deja rodar la barra hacia los dedos y súbela cerrando la mano y doblando la muñeca.',
    'Recorrido corto y controlado; los codos no se mueven.'],
  'Curl inverso con barra': [
    'De pie, barra cogida con las palmas hacia abajo, a la anchura de los hombros.',
    'Dobla los codos y sube la barra hasta el pecho sin separarlos del cuerpo.',
    'Las muñecas, rectas. Se nota encima del antebrazo, cerca del codo.'],
  'Colgarse de una barra': [
    'Cógete a una barra con las palmas hacia delante, a la anchura de los hombros.',
    'Cuelga con los brazos estirados y los hombros activos, lejos de las orejas.',
    'Aguanta el tiempo que puedas apretando bien la barra. Se apunta en segundos.'],
  'Apretar una pelota o una toalla': [
    'Coge una pelota blanda o una toalla enrollada con una mano.',
    'Aprieta fuerte unos segundos y suelta despacio.',
    'Se nota en todo el antebrazo. Cambia de mano. Se apunta en segundos.'],
  'Paseo del granjero': [
    'Coge una mancuerna pesada en cada mano (o dos bolsas cargadas), con los brazos a los lados.',
    'Camina erguido, a pasos cortos, sin dejar que los hombros caigan hacia delante.',
    'Aprieta el agarre todo el rato: se nota en antebrazos y trapecio. Se apunta en segundos.'],
  // Bíceps
  'Curl martillo con mancuernas': [
    'De pie, una mancuerna en cada mano con las palmas mirándose.',
    'Sube doblando los codos sin girar la muñeca, como si cogieras un martillo.',
    'Los codos, pegados al cuerpo. Reparte el trabajo entre el bíceps y el antebrazo.'],
  'Curl concentrado con mancuerna': [
    'Sentado, apoya el codo en la cara interna del muslo, con el brazo colgando.',
    'Sube la mancuerna hacia el hombro sin mover el brazo del muslo.',
    'Aprieta un segundo arriba y baja despacio. Cambia de brazo.'],
  'Curl de bíceps con barra': [
    'De pie, barra cogida con las palmas hacia arriba, a la anchura de los hombros.',
    'Sube la barra doblando los codos, que no se separan del cuerpo.',
    'Sin balancear la espalda: si tienes que echarte atrás, sobra peso.'],
  'Curl de bíceps en polea': [
    'De frente a una polea baja, barra o asa cogida con las palmas hacia arriba.',
    'Sube doblando los codos, pegados al cuerpo, y baja sin dejar caer el peso.',
    'El cable tira todo el recorrido: no hay descanso abajo.'],
  'Curl de bíceps con banda': [
    'Pisa la banda con los dos pies y coge un extremo en cada mano, palmas hacia arriba.',
    'Sube las manos hacia los hombros con los codos pegados al cuerpo.',
    'Arriba es donde más tira. Baja despacio.'],
  'Curl de bíceps con una mochila cargada': [
    'De pie, coge una mochila cargada por el asa con las dos manos, palmas hacia arriba.',
    'Súbela hacia el pecho doblando los codos, pegados al cuerpo.',
    'Baja despacio. Añade libros o botellas para cargar más.'],
  'Dominadas con las palmas hacia ti': [
    'Cuélgate de la barra con las palmas mirando hacia ti, a la anchura de los hombros.',
    'Sube hasta pasar la barbilla tirando de los codos hacia abajo.',
    'Con este agarre trabaja más el bíceps. Baja del todo, sin dejarte caer.'],
  // Tríceps
  'Extensión de tríceps con mancuerna': [
    'Sentado o de pie, sube una mancuerna con las dos manos por encima de la cabeza.',
    'Dobla los codos para bajarla detrás de la nuca y estíralos para subirla.',
    'Los codos apuntan al frente y no se abren. Costillas abajo, sin arquear la espalda.'],
  'Extensión de tríceps en polea': [
    'De frente a una polea alta, cuerda o barra cogida con los codos pegados a las costillas.',
    'Estira los codos empujando hacia abajo hasta tener los brazos rectos.',
    'Solo se mueve el antebrazo: los codos no suben ni se van hacia delante.'],
  'Press francés con barra': [
    'Tumbado en un banco, barra arriba con los brazos estirados y agarre estrecho.',
    'Dobla solo los codos para bajar la barra hacia la frente y estíralos para subir.',
    'Los codos apuntan al techo y no se abren. Empieza con poco peso.'],
  'Patada de tríceps con mancuerna': [
    'Apoya una mano y esa rodilla en un banco, espalda plana; la otra mano, con la mancuerna.',
    'Con el brazo pegado al costado y paralelo al suelo, estira el codo hacia atrás.',
    'Aprieta un segundo con el brazo recto. El brazo no se balancea.'],
  'Fondos en banco': [
    'Manos en el borde de una silla o un banco detrás de ti, piernas al frente.',
    'Baja doblando los codos hacia atrás hasta unos 90° y empuja para subir.',
    'La espalda, cerca del banco. Con las rodillas dobladas es más fácil.'],
  'Flexiones diamante': [
    'En posición de flexión, manos juntas bajo el pecho formando un rombo con pulgares e índices.',
    'Baja el pecho hacia las manos con los codos pegados al cuerpo y empuja.',
    'Es la flexión que más carga el tríceps. Con las rodillas en el suelo es más fácil.'],
  // Dorsales
  'Remo con mancuerna': [
    'Apoya una mano y esa rodilla en un banco, con la espalda plana; la mancuerna, colgando.',
    'Tira del codo hacia la cadera, pegado al cuerpo, y baja controlando.',
    'No gires el tronco para subirla. Se nota en el costado de la espalda.'],
  'Jalón al pecho': [
    'Sentado con los muslos sujetos, coge la barra algo más ancha que los hombros.',
    'Baja la barra hasta la parte alta del pecho llevando los codos hacia abajo y atrás.',
    'Pecho arriba, sin echarte atrás para ayudarte. Sube despacio.'],
  'Remo invertido bajo una mesa': [
    'Túmbate bajo una mesa firme y agárrate al borde, con el cuerpo recto y los talones en el suelo.',
    'Tira del pecho hacia la mesa juntando los omóplatos y baja despacio.',
    'Comprueba antes que la mesa aguanta. Con las rodillas dobladas es más fácil.'],
  'Remo con una mochila cargada': [
    'De pie, inclina el tronco con la espalda recta y las rodillas algo dobladas; la mochila, colgando.',
    'Tira de ella hacia el ombligo con los codos pegados al cuerpo.',
    'La espalda no se redondea. Se puede hacer a una mano, apoyando la otra en una silla.'],
  'Remo con barra': [
    'De pie, tronco inclinado unos 45° con la espalda recta; barra colgando con los brazos estirados.',
    'Tira de la barra hacia el ombligo llevando los codos atrás y baja controlando.',
    'El tronco no sube y baja con la barra. Si la zona lumbar se cansa antes, baja el peso.'],
  'Jalón con los brazos rectos en polea': [
    'De pie frente a una polea alta, barra cogida con los brazos casi estirados.',
    'Baja la barra en arco hasta los muslos sin doblar los codos.',
    'Se nota en los costados. El tronco, quieto y algo inclinado.'],
  'Pullover con mancuerna': [
    'Tumbado en un banco, una mancuerna cogida con las dos manos sobre el pecho, codos algo doblados.',
    'Llévala en arco por detrás de la cabeza hasta notar el estiramiento y vuelve.',
    'Costillas abajo: la espalda no se arquea. Poco peso y despacio.'],
  'Remo con banda': [
    'Sentado con las piernas estiradas, pasa la banda por los pies y coge un extremo en cada mano.',
    'Tira de los codos hacia atrás, pegados al cuerpo, juntando los omóplatos.',
    'La espalda, recta, sin echarte atrás. Vuelve despacio.'],
  // Lumbares
  'Buenos días sin peso': [
    'De pie, manos en la nuca o cruzadas en el pecho, rodillas algo dobladas.',
    'Lleva la cadera atrás e inclina el tronco con la espalda recta hasta casi la horizontal.',
    'Sube apretando glúteos. Se nota detrás de los muslos y en la zona lumbar.'],
  'Brazo y pierna contrarios a cuatro apoyos': [
    'A cuatro apoyos, manos bajo los hombros y rodillas bajo la cadera.',
    'Estira a la vez un brazo al frente y la pierna contraria atrás, sin girar la cadera.',
    'Aguanta dos segundos y cambia. La zona lumbar no se hunde.'],
  'Extensión lumbar en banco': [
    'En el banco de lumbares, cadera en el borde del apoyo y tobillos sujetos.',
    'Baja el tronco redondeando poco y sube hasta quedar en línea con las piernas.',
    'No subas más allá de la línea recta. Los brazos, cruzados en el pecho.'],
  // Isquios
  'Curl femoral': [
    'En la máquina, tumbado o sentado, con el rodillo justo por encima de los talones.',
    'Dobla las rodillas llevando los talones hacia los glúteos y vuelve despacio.',
    'La cadera no se levanta del apoyo. Se nota detrás del muslo.'],
  'Peso muerto rumano con mancuernas': [
    'De pie, una mancuerna en cada mano delante de los muslos, rodillas un poco dobladas.',
    'Lleva la cadera atrás y baja las mancuernas pegadas a las piernas hasta media espinilla.',
    'Espalda recta todo el rato. Sube empujando la cadera adelante.'],
  'Peso muerto rumano con barra': [
    'De pie, barra delante de los muslos, agarre a la anchura de los hombros, rodillas algo dobladas.',
    'Lleva la cadera atrás y baja la barra pegada a las piernas hasta notar que tiran los isquios.',
    'Espalda recta: si se redondea, has bajado demasiado.'],
  'Peso muerto a una pierna': [
    'De pie sobre una pierna, con esa rodilla un poco doblada.',
    'Inclina el tronco y sube la otra pierna atrás, en línea con la espalda.',
    'La cadera mira al suelo, sin abrirse. Apóyate en una pared si pierdes el equilibrio.'],
  'Curl femoral deslizando los talones': [
    'Tumbado boca arriba, talones sobre una toalla en suelo liso (o en calcetines), cadera arriba.',
    'Estira las piernas deslizando los talones y recógelos sin bajar la cadera.',
    'Si es muy duro, baja la cadera para volver. Se nota detrás del muslo.'],
  'Curl nórdico': [
    'De rodillas sobre algo blando, con los tobillos sujetos bajo un mueble o por alguien.',
    'Déjate caer hacia delante despacio, con el cuerpo recto de rodillas a cabeza.',
    'Frena con los isquios todo lo que puedas y ayúdate de las manos para volver. Es muy exigente.'],
  'Curl femoral con banda': [
    'Tumbado boca abajo, banda atada a un punto bajo y al tobillo.',
    'Dobla la rodilla llevando el talón al glúteo y vuelve despacio.',
    'La cadera, pegada al suelo. Cambia de pierna.'],
  // Cuádriceps y gemelos
  'Extensión de cuádriceps': [
    'Sentado en la máquina, espalda apoyada y el rodillo sobre los tobillos.',
    'Estira las rodillas hasta casi bloquearlas y baja despacio.',
    'Aprieta un segundo arriba. Si molesta la rodilla, acorta el recorrido.'],
  'Sentadilla isométrica en la pared': [
    'Espalda contra la pared, baja hasta tener rodillas y cadera a 90°, como sentado en una silla.',
    'Aguanta ahí con los pies planos y las rodillas sobre los tobillos.',
    'Sin apoyar las manos en los muslos. Se apunta en segundos.'],
  'Subir a un banco': [
    'De pie frente a un banco o un escalón alto, apoya un pie entero encima.',
    'Sube empujando con esa pierna hasta estirarla y baja despacio con la misma.',
    'No te impulses con la pierna de abajo. Cambia de pierna.'],
  'Elevaciones de gemelos': [
    'De pie, con las puntas de los pies en un escalón y los talones fuera (o en el suelo).',
    'Sube de puntillas todo lo que puedas y baja despacio hasta notar el estiramiento.',
    'Rodillas estiradas. Agárrate a algo para no perder el equilibrio.'],
  'Elevaciones de gemelos a una pierna': [
    'De pie sobre una pierna, con la punta en un escalón; agárrate a algo.',
    'Sube de puntillas todo lo que puedas y baja despacio por debajo del escalón.',
    'Es la versión dura sin material. Cambia de pierna.'],
  'Elevaciones de gemelos con mancuernas': [
    'De pie, una mancuerna en cada mano y las puntas de los pies en un escalón o un disco.',
    'Sube de puntillas, aguanta un segundo arriba y baja despacio.',
    'Sin rebotar abajo: el rebote lo hace el tendón, no el músculo.'],
  'Elevaciones de gemelos en máquina': [
    'En la máquina de pie, hombros bajo las almohadillas y puntas en la plataforma.',
    'Sube de puntillas todo lo que puedas y baja hasta notar el estiramiento.',
    'Rodillas estiradas, sin bloquearlas de golpe.'],
  'Elevaciones de gemelos sentado': [
    'Sentado en la máquina, almohadilla sobre las rodillas y puntas en la plataforma.',
    'Sube los talones todo lo que puedas y baja despacio.',
    'Con la rodilla doblada trabaja el sóleo, la parte profunda del gemelo.'],
  // Cuerpo entero
  'Burpees': [
    'De pie, baja a cuclillas y apoya las manos en el suelo.',
    'Lanza los pies atrás hasta la plancha, haz una flexión si puedes y recoge los pies.',
    'Salta estirando el cuerpo. Sin la flexión ni el salto es más fácil.'],
  // Cuello: siempre suave, sin dolor ni mareo
  'Cuello: barbilla hacia atrás (sacar papada)': [
    'Sentado erguido, mirando al frente.',
    'Lleva la barbilla recta hacia atrás, como sacando papada, sin bajar ni subir la cabeza.',
    'Aguanta dos segundos y suelta. Se nota en la base del cráneo y delante del cuello.'],
  'Cuello: empujar la frente contra la mano': [
    'Sentado erguido, apoya la palma en la frente.',
    'Empuja la frente contra la mano sin que la cabeza se mueva.',
    'Fuerza suave, a la mitad de lo que podrías. Se apunta en segundos.'],
  'Cuello: empujar la sien contra la mano': [
    'Sentado erguido, apoya la palma en la sien.',
    'Empuja la cabeza de lado contra la mano sin que se mueva.',
    'Fuerza suave y sin subir el hombro. Cambia de lado. Se apunta en segundos.'],
  'Cuello: empujar la nuca contra las manos': [
    'Sentado erguido, entrelaza las manos detrás de la cabeza.',
    'Empuja la cabeza hacia atrás contra las manos sin que se mueva.',
    'Barbilla recogida y fuerza suave. Se apunta en segundos.'],
  'Cuello: levantar la cabeza tumbado boca arriba': [
    'Tumbado boca arriba, rodillas dobladas; recoge la barbilla.',
    'Levanta la cabeza dos o tres centímetros del suelo y bájala despacio.',
    'La barbilla sigue recogida todo el rato. Para si molesta.'],
  'Cuello: empujar la frente contra una banda': [
    'Ata una banda floja a la altura de la cabeza y pásala por la frente, de espaldas al anclaje.',
    'Da un paso hasta que tire un poco y aguanta con la cabeza recta.',
    'La barbilla, recogida. Tensión suave. Se apunta en segundos.'],
  'Cuello: levantar la cabeza tumbado de lado': [
    'Tumbado de lado, con la cabeza colgando un poco o apoyada en el brazo de abajo.',
    'Sube la cabeza hacia el hombro de arriba, sin girarla, y baja despacio.',
    'Recorrido corto. Cambia de lado.'],
  'Cuello: empujar la sien contra una banda': [
    'Ata una banda floja a la altura de la cabeza y pásala por la sien, de lado al anclaje.',
    'Sepárate hasta que tire un poco y aguanta con la cabeza recta.',
    'Sin inclinar el tronco ni subir el hombro. Cambia de lado. Se apunta en segundos.'],
  'Cuello: levantar la cabeza tumbado boca abajo': [
    'Tumbado boca abajo, frente apoyada en las manos o en una toalla.',
    'Con la barbilla recogida, despega la frente dos o tres centímetros y baja despacio.',
    'Mira al suelo: no eches la cabeza atrás.'],
  'Cuello: empujar la nuca contra una banda': [
    'Ata una banda floja a la altura de la cabeza y pásala por la nuca, de frente al anclaje.',
    'Da un paso atrás hasta que tire un poco y aguanta con la cabeza recta.',
    'Barbilla recogida. Tensión suave. Se apunta en segundos.'],
  // ── Core: sujetar el tronco quieto mientras algo intenta moverlo ──
  'Bicho muerto (brazo y pierna contrarios boca arriba)': [
    'Tumbado boca arriba, brazos al techo y rodillas a 90° sobre la cadera.',
    'Baja a la vez un brazo hacia atrás y la pierna contraria hacia el suelo, y vuelve. Alterna.',
    'La zona lumbar no se despega del suelo en ningún momento: si se arquea, baja menos.'],
  'Plancha con toques de hombro': [
    'En plancha con los brazos estirados y los pies algo separados.',
    'Toca un hombro con la mano contraria y vuelve a apoyar. Alterna.',
    'La cadera no se balancea: como si llevaras un vaso de agua en la espalda.'],
  'Barca (hollow)': [
    'Tumbado boca arriba, aprieta la zona lumbar contra el suelo.',
    'Despega hombros y piernas unos centímetros, brazos estirados tras la cabeza, y aguanta.',
    'Si la lumbar se despega, dobla las rodillas o sube más las piernas. Se apunta en segundos.'],
  'Vacío abdominal': [
    'De pie o a cuatro apoyos, suelta todo el aire.',
    'Mete el ombligo hacia la columna, como abrochando un pantalón estrecho, y aguanta.',
    'Sigue respirando corto sin soltar la tripa. Trabaja la faja profunda. Se apunta en segundos.'],
  Escaladores: [
    'En plancha con los brazos estirados y las manos bajo los hombros.',
    'Lleva una rodilla al pecho y cambia de pierna a ritmo, como corriendo en el sitio.',
    'La cadera no sube ni rebota: el tronco sigue en línea.'],
  'Rueda abdominal': [
    'De rodillas, con las manos en la rueda bajo los hombros.',
    'Rueda hacia delante hasta donde aguantes sin arquear la espalda y vuelve tirando del abdomen.',
    'Glúteos apretados y costillas abajo. Al principio, recorrido corto.'],
  'Press Pallof con banda': [
    'De lado al anclaje de la banda, con ella cogida con las dos manos contra el pecho.',
    'Estira los brazos al frente, aguanta dos segundos y vuelve.',
    'La banda tira para girarte y el tronco no gira: ese es el ejercicio. Cambia de lado.'],
  'Press Pallof en polea': [
    'De lado a la polea a la altura del pecho, asa cogida con las dos manos contra el esternón.',
    'Estira los brazos al frente, aguanta dos segundos y vuelve.',
    'Caderas y hombros miran al frente todo el rato. Cambia de lado.'],
  'Plancha con los pies en un balón': [
    'Antebrazos en el suelo y empeines o espinillas sobre un balón grande.',
    'Cuerpo en línea de la cabeza a los pies, y aguanta sin que el balón se mueva.',
    'Si la cadera se hunde, para: es más exigente que la plancha normal. Se apunta en segundos.'],
  // ── Antebrazos: más opciones en casa y de agarre ──
  'Curl de muñeca con una botella de agua': [
    'Sentado, antebrazo apoyado en el muslo con la palma hacia arriba y la botella en la mano.',
    'Deja bajar la muñeca y súbela todo lo que puedas, sin mover el antebrazo.',
    'Despacio y con muchas repeticiones: trabaja la cara interna del antebrazo.'],
  'Curl de muñeca inverso con una botella de agua': [
    'Sentado, antebrazo apoyado en el muslo con la palma hacia abajo y la botella en la mano.',
    'Sube el dorso de la mano hacia ti y baja despacio.',
    'Trabaja la cara de arriba del antebrazo, la que suele estar más débil.'],
  'Girar la muñeca con un martillo': [
    'Sentado, antebrazo apoyado en el muslo y un martillo cogido por el final del mango.',
    'Gira la muñeca dejando caer la cabeza del martillo a un lado y luego al otro.',
    'Despacio y sin mover el codo. Cuanto más lejos cojas el mango, más cuesta.'],
  'Flexiones sobre las yemas de los dedos': [
    'Posición de flexión, apoyado en las yemas de los dedos bien abiertos.',
    'Baja y sube como en una flexión normal, sin que los dedos se doblen.',
    'Empieza de rodillas o solo aguantando arriba: carga mucho los dedos.'],
  'Enrollar una cuerda con peso': [
    'De pie, brazos al frente, con un palo del que cuelga un peso atado a una cuerda.',
    'Gira el palo con las muñecas hasta enrollar toda la cuerda y desenróllala despacio.',
    'Si los hombros se cansan antes, hazlo con los codos pegados al cuerpo.'],
  'Abrir los dedos contra una goma': [
    'Pon una goma elástica alrededor de los cinco dedos, juntos.',
    'Abre la mano todo lo que puedas contra la goma y cierra despacio.',
    'Compensa tanto apretar: trabaja los músculos que abren la mano.'],
  'Colgarse de una toalla': [
    'Pasa una toalla (o dos) por encima de una barra y coge un extremo con cada mano.',
    'Cuélgate con los brazos estirados y los hombros activos, y aguanta.',
    'Agarre mucho más exigente que la barra. Se apunta en segundos.'],
  'Curl de muñeca en polea': [
    'Sentado frente a una polea baja, antebrazos apoyados en los muslos y barra con las palmas arriba.',
    'Sube las muñecas todo lo que puedas y baja despacio.',
    'La polea mantiene la tensión en todo el recorrido.'],
  'Sujetar discos con los dedos (pinza)': [
    'De pie, coge un disco con cada mano haciendo pinza entre el pulgar y los otros dedos.',
    'Aguanta con los brazos colgando a los lados.',
    'Trabaja el pulgar, que casi nada más entrena. Se apunta en segundos.'],
  // ── Aductores: cara interna del muslo ──
  'Plancha Copenhague': [
    'De lado, antebrazo en el suelo y la pierna de arriba apoyada en un banco o una silla.',
    'Levanta la cadera hasta quedar en línea y sube la pierna de abajo hasta tocar el banco.',
    'Empieza apoyando la rodilla (más fácil) y con pocos segundos: carga mucho la ingle.'],
  'Apretar un balón entre las rodillas': [
    'Tumbado boca arriba o sentado, rodillas dobladas y un balón o cojín entre ellas.',
    'Aprieta el balón con las rodillas y aguanta sin cortar la respiración.',
    'Es el más suave: sirve para empezar o tras una molestia. Se apunta en segundos.'],
  'Elevación de la pierna de abajo tumbado de lado': [
    'Tumbado de lado, cruza la pierna de arriba por delante y apoya ese pie en el suelo.',
    'Levanta la pierna de abajo estirada, con el pie mirando al frente, y baja despacio.',
    'Recorrido corto: se nota en la cara interna del muslo de abajo.'],
  'Zancada lateral': [
    'De pie, da un paso largo hacia un lado con los dos pies mirando al frente.',
    'Dobla la rodilla de ese lado echando la cadera atrás; la otra pierna queda estirada.',
    'Empuja el suelo para volver al centro. Alterna los lados.'],
  'Máquina de aductores': [
    'Sentado con la espalda apoyada y las almohadillas por dentro de las rodillas.',
    'Cierra las piernas hasta juntarlas y ábrelas despacio.',
    'Sin abrir de más al empezar: el recorrido, el que te deje la cadera sin tirones.'],
  'Aducción de cadera en polea': [
    'De lado a una polea baja, con la tobillera en la pierna más cercana a ella.',
    'Cruza esa pierna por delante de la de apoyo y vuelve despacio.',
    'Agárrate a algo y no inclines el tronco: se mueve solo la pierna.'],
  'Aducción de cadera con banda': [
    'De lado al anclaje, con la banda en el tobillo de la pierna más cercana a él.',
    'Cruza esa pierna por delante de la de apoyo y vuelve despacio.',
    'El tronco, quieto y erguido; el pie mira al frente.'],
  // ── Cuádriceps por partes ──
  'Sentadilla hack': [
    'En la máquina, espalda y hombros pegados al respaldo y pies al ancho de la cadera.',
    'Suelta los seguros y baja hasta que los muslos queden paralelos a la plataforma o algo más.',
    'Sube empujando con el pie entero, sin bloquear las rodillas de golpe.'],
  'Sentadilla sissy': [
    'De pie, agarrado a algo fijo con una mano, sube a las puntas de los pies.',
    'Lleva las rodillas adelante y abajo mientras el tronco se inclina atrás, en línea con los muslos.',
    'Baja solo hasta donde controles y sube empujando con el muslo. Si molesta la rodilla, no lo hagas.'],
  'Extensión de rodilla sentado': [
    'Sentado en una silla alta, con la espalda apoyada y los muslos sobre el asiento.',
    'Estira una rodilla del todo, aprieta el muslo dos segundos y baja despacio.',
    'Para hacerlo más duro, cuelga una mochila del tobillo. Cambia de pierna.'],
  'Elevación de pierna recta tumbado': [
    'Tumbado boca arriba, una rodilla doblada con el pie apoyado y la otra pierna estirada.',
    'Aprieta el muslo y sube la pierna recta hasta la altura de la otra rodilla.',
    'Baja despacio sin apoyar del todo y sin arquear la espalda. Cambia de pierna.'],
  'Extensión de cuádriceps con banda': [
    'Sentado, ata la banda a la pata de la silla y a un tobillo.',
    'Estira la rodilla contra la banda hasta dejar la pierna recta y aguanta un segundo.',
    'Vuelve despacio, sin dejar que la banda tire de golpe. Cambia de pierna.'],
  'Sentadilla con los talones elevados': [
    'De pie, con los talones sobre un libro grueso o un disco y los pies al ancho de la cadera.',
    'Baja recto, dejando que las rodillas avancen sobre las puntas, con el tronco erguido.',
    'Baja todo lo que puedas sin dolor: cuanto más se dobla la rodilla, más trabaja el muslo.'],
  'Bajada lenta de escalón': [
    'De pie sobre un escalón, con un pie apoyado y el otro en el aire por delante.',
    'Dobla la rodilla de apoyo y baja tres segundos hasta tocar el suelo con el talón libre.',
    'Sube sin impulsarte con el pie de abajo; la rodilla sigue la línea del pie.'],
  'Extensión final de rodilla con banda': [
    'De pie, pasa una banda atada a algo fijo por detrás de una rodilla, de cara al anclaje.',
    'Deja que la banda te doble un poco la rodilla y estírala del todo apretando el muslo.',
    'Aguanta dos segundos estirada, con el pie entero en el suelo. Cambia de pierna.'],
  // ── Tibial ──
  'Elevación de puntas apoyado en la pared': [
    'Apoya la espalda en una pared y adelanta los pies unos dos palmos, con las piernas rectas.',
    'Sube las puntas de los pies todo lo que puedas, quedándote sobre los talones.',
    'Baja despacio. Cuanto más lejos de la pared estén los pies, más cuesta.'],
  'Caminar de talones': [
    'De pie, levanta las puntas y quédate apoyado solo en los talones.',
    'Camina con pasos cortos sin dejar caer las puntas, con el cuerpo erguido.',
    'Cuenta los pasos como repeticiones: de 20 a 30 por serie.'],
  'Elevación de puntas con banda': [
    'Sentado en el suelo con una pierna estirada, ata la banda a algo fijo y al empeine.',
    'Tira de la punta del pie hacia ti contra la banda, sin mover la rodilla.',
    'Vuelve despacio hasta estirar el pie. Cambia de pierna.'],
  'Elevación de puntas con mancuerna': [
    'Sentado en un banco alto, sujeta una mancuerna entre los dos pies, que cuelgan.',
    'Sube las puntas hacia las espinillas todo lo que puedas y aguanta un segundo.',
    'Baja despacio. Empieza con poco peso: es un músculo pequeño.'],

  // ── Cardio y deportes: cómo hacerlos bien y a qué ritmo ──
  'Correr suave': [
    'Ritmo al que puedas hablar con frases enteras; si no puedes, afloja.',
    'Pasos cortos y frecuentes, pisando debajo del cuerpo y no por delante.',
    'Hombros sueltos y brazos a 90°. Empieza con cinco minutos andando.'],
  'Correr rápido': [
    'Calienta antes diez minutos de carrera suave: en frío es cuando hay tirones.',
    'Tronco algo inclinado hacia delante, zancada viva y braceo enérgico.',
    'Mejor por series (un minuto fuerte, dos suaves) que todo seguido.'],
  Caminar: [
    'Paso cómodo y continuo, con la mirada al frente y los hombros sueltos.',
    'Apoya el talón y empuja con los dedos; los brazos acompañan.',
    'Cuenta el tiempo andando seguido, no los ratos sueltos del día.'],
  'Caminar rápido': [
    'Ritmo al que notes la respiración pero puedas hablar.',
    'Pasos más frecuentes, no más largos, y brazos doblados a 90° marcando el ritmo.',
    'En cuesta arriba sube el esfuerzo sin tener que correr.'],
  Senderismo: [
    'Subiendo, pasos cortos y el pie entero apoyado; bajando, rodillas algo dobladas.',
    'Mochila pegada a la espalda y un ritmo que puedas mantener horas.',
    'Bebe antes de tener sed. En las bajadas es donde más sufren las rodillas.'],
  Bicicleta: [
    'Sillín a una altura que deje la rodilla casi estirada con el pedal abajo.',
    'Pedaleo ligero y rápido mejor que duro y lento.',
    'Espalda larga, codos algo doblados y manos sin apretar el manillar.'],
  'Bicicleta estática': [
    'Ajusta el sillín: rodilla casi estirada con el pedal abajo, sin balancear la cadera.',
    'Empieza cinco minutos con poca resistencia y súbela después.',
    'Alterna tramos fuertes y suaves, y no cargues el peso en el manillar.'],
  'Elíptica': [
    'Erguido, con el pie entero apoyado en el pedal y sin colgarte de los agarres.',
    'Empuja y tira también con los brazos para repartir el trabajo.',
    'Sube la resistencia antes que la velocidad: sin resistencia es dejarse llevar.'],
  'Natación': [
    'Cuerpo horizontal y cabeza baja: mirar al frente hunde las piernas.',
    'Brazada larga, soltando el aire dentro del agua y cogiéndolo al girar la cabeza.',
    'Largos tranquilos con descansos cortos antes que pocos a tope.'],
  'Remo en máquina': [
    'Empuja primero con las piernas, luego inclina el tronco atrás y al final tira de los brazos.',
    'Vuelve al revés: brazos, tronco y piernas, el doble de despacio que al tirar.',
    'Espalda recta todo el rato; el agarre llega a la parte baja del pecho.'],
  Yoga: [
    'Entra en cada postura hasta notar tensión, no dolor, y respira por la nariz.',
    'Sin rebotes ni forzar para llegar más lejos: la postura se adapta a ti.',
    'Si una postura molesta en una articulación, sal de ella o usa un apoyo.'],
  Pilates: [
    'Antes de cada movimiento, mete el ombligo y sujeta la cintura.',
    'Movimientos lentos y controlados, soltando el aire en el esfuerzo.',
    'Pocas repeticiones bien hechas: si pierdes el control del tronco, para.'],
  'Pádel': [
    'Calienta hombros, muñecas y tobillos antes: hay muchos arranques y giros.',
    'Rodillas dobladas y pasos cortos de ajuste antes de cada golpe.',
    'El golpe sale de girar el tronco, no solo del brazo. Apunta el tiempo de juego.'],
  'Fútbol': [
    'Calienta diez minutos con carrera suave, cambios de dirección y algún sprint corto.',
    'Es esfuerzo a tirones, con sprints y pausas. Apunta el tiempo que has jugado tú.',
    'Estira isquios, aductores y gemelos al acabar: son los que más se cargan.'],
};
