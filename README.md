# 🌍 WhereScan: Caçador de Preços de Voos Inteligente

**WhereScan** é uma aplicação web moderna desenvolvida em Python e JavaScript projetada para encontrar as melhores ofertas de voos, incluindo companhias de baixo custo (low-cost) como Ryanair, EasyJet e Vueling. O sistema utiliza uma estratégia resiliente de busca em múltiplas APIs e oferece links diretos para reserva.

## 🚀 Funcionalidades Principais

- 🔍 **Busca em Duas Camadas (Resiliência)**: O backend tenta primeiro a API **Sky Scrapper (Skyscanner)** para dados mais precisos. Caso a quota esgote, ele faz fallback automático para a API **Fly Scraper**.
- 📍 **Autocomplete Local**: Sugestões de aeroportos instantâneas baseadas em um banco de dados local (`airports.json`), economizando chamadas de API e garantindo velocidade.
- 📅 **Varredura de Período**: Permite escanear preços ao longo de 1, 2, 3 ou 6 meses para encontrar o dia mais barato para viajar.
- 🔗 **Booking Hub**: Links dinâmicos integrados para finalização de reserva no **Google Flights**, **Skyscanner** e **Omio** (especialmente útil para rotas que exigem conexões de ônibus ou trem).
- 💎 **Interface Premium**: Design moderno com Glassmorphism, animações suaves e modo escuro elegante.

## 🛠️ Tecnologias Utilizadas

- **Backend**: Python 3, Flask, Requests, Python-Dotenv.
- **Frontend**: Vanilla JavaScript (ES6+), HTML5, CSS3 (Custom Variables/Flexbox/Grid), Phosphor Icons.
- **APIs**: Sky Scrapper (RapidAPI), Fly Scraper (RapidAPI).

## ⚙️ Instalação e Configuração

1. **Clone o repositório**:
   ```bash
   git clone https://github.com/allanrgc/wherescan.git
   cd wherescan
   ```

2. **Instale as dependências**:
   ```bash
   pip install -r requirements.txt
   ```

3. **Configure as chaves da API**:
   Crie um arquivo `.env` na raiz do projeto e adicione sua chave do RapidAPI:
   ```env
   RAPIDAPI_KEY=SUA_CHAVE_AQUI
   ```

4. **Inicie o servidor**:
   ```bash
   python app.py
   ```

5. **Acesse no navegador**:
   Abra `http://127.0.0.1:5000`

## 📂 Estrutura do Projeto

- `app.py`: Servidor Flask e lógica de integração com as APIs.
- `airports.json`: Base de dados local para autocomplete rápido.
- `frontend/index.html`: Estrutura principal da interface.
- `frontend/style.css`: Estilização e design system.
- `frontend/script.js`: Lógica de busca, varredura e renderização de resultados.

---
Desenvolvido por [AllanRGC](https://github.com/allanrgc)
