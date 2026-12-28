import { Card } from '../../components/ui/card';
import { Icon } from '../../components/ui/icon';
import { Container, PageHeader } from '../../components/ui/layout';
export function SellChoice() {
  return (
    <Container as="main" id="main" width="content" className="seller-page">
      <PageHeader
        eyebrow="Продажа"
        title="Что вы хотите продать?"
        description="Выберите тип объявления. Черновик можно сохранить до добавления фотографий."
      />
      <div className="seller-choice">
        <Card
          variant="interactive"
          href="/sell/car"
          aria-labelledby="sell-car-title"
          aria-describedby="sell-car-description"
        >
          <span className="seller-choice-icon" aria-hidden="true">
            <Icon name="car" />
          </span>
          <h2 id="sell-car-title">Автомобиль</h2>
          <p id="sell-car-description">
            Характеристики, цена, фотографии и местоположение.
          </p>
          <span className="seller-choice-link">Создать объявление →</span>
        </Card>
        <Card
          variant="interactive"
          href="/sell/part"
          aria-labelledby="sell-part-title"
          aria-describedby="sell-part-description"
        >
          <span className="seller-choice-icon" aria-hidden="true">
            <Icon name="part" />
          </span>
          <h2 id="sell-part-title">Запчасть</h2>
          <p id="sell-part-description">
            Описание детали, совместимость, остаток и фотографии. Местоположение
            необязательно.
          </p>
          <span className="seller-choice-link">Создать объявление →</span>
        </Card>
      </div>
    </Container>
  );
}
