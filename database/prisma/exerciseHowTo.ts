// «Cómo se hace» de los ejercicios de fuerza de los músculos con partes (pecho, hombros y glúteos): tres pasos cortos
// por ejercicio (postura, movimiento y dónde se nota o qué evitar), por nombre exacto del catálogo. `exercises.ts` los
// une a cada ejercicio. Los que ya tienen animación propia no están aquí: sus claves viven con la animación, en la web.
// Hay test que exige que todo ejercicio que nombra una parte de estos músculos tenga pasos o animación.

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
};
