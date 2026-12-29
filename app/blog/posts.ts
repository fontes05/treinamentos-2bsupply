
export type BlogPost = {
  slug: string;
  titulo: string;
  categoria: string;
  resumo: string;
  imagem?: string;
  tempoLeitura: string;
  secoes: {
    titulo: string;
    paragrafos: string[];
  }[];
};

export const posts: BlogPost[] = [
  {
    slug: "como-a-inteligencia-artificial-transforma-a-area-de-compras",
    titulo: "Como a inteligência artificial transforma a área de Compras",
    categoria: "Inteligência Artificial",
    resumo:
      "Entenda como a inteligência artificial pode apoiar decisões, automatizar tarefas e aumentar a produtividade dos profissionais de suprimentos.",
    tempoLeitura: "3 min",
    secoes: [
      {
        titulo: "Uma nova realidade para os profissionais de compras",
        paragrafos: [
          "A inteligência artificial está transformando a maneira como as empresas organizam informações, avaliam fornecedores e tomam decisões estratégicas.",
          "Na área de Compras, essas tecnologias podem reduzir o tempo dedicado a atividades operacionais e permitir que os profissionais concentrem seus esforços em análises, negociações e planejamento."
        ]
      },
      {
        titulo: "Como aplicar inteligência artificial em suprimentos",
        paragrafos: [
          "Entre as aplicações estão a comparação de propostas comerciais, a classificação de despesas, a organização de documentos e a identificação de padrões nos dados de compras.",
          "A IA também pode auxiliar na elaboração de estratégias de negociação e na preparação de relatórios gerenciais."
        ]
      },
      {
        titulo: "O papel do comprador continua fundamental",
        paragrafos: [
          "A tecnologia não substitui a experiência profissional, o relacionamento com fornecedores ou a capacidade de avaliar riscos.",
          "É importante validar as informações produzidas pela IA e estabelecer regras para proteger dados comerciais e informações confidenciais."
        ]
      },
      {
        titulo: "Como se preparar para essa transformação",
        paragrafos: [
          "Desenvolver competências em análise de dados, inteligência artificial e gestão estratégica é um caminho importante para os profissionais que desejam acompanhar a evolução do setor.",
          "A capacitação contínua ajuda a identificar oportunidades de aplicação da tecnologia e a utilizá-la de maneira responsável."
        ]
      }
    ]
  },
  {
    slug: "o-que-e-strategic-sourcing",
    titulo: "O que é Strategic Sourcing e como aplicar na gestão de Compras?",
    categoria: "Strategic Sourcing",
    resumo:
      "Conheça os fundamentos do Strategic Sourcing e descubra como estruturar processos de compras mais estratégicos e eficientes.",
    tempoLeitura: "3 min",
    secoes: [
      {
        titulo: "O conceito de Strategic Sourcing",
        paragrafos: [
          "Strategic Sourcing é uma abordagem estruturada de compras que considera não apenas o preço de aquisição, mas também os custos totais, os riscos, a qualidade e o relacionamento com fornecedores.",
          "Seu objetivo é alinhar as decisões de compras às necessidades e aos objetivos estratégicos da organização."
        ]
      },
      {
        titulo: "Análise de gastos e necessidades",
        paragrafos: [
          "O processo começa com o entendimento das despesas da empresa, das categorias de compras e das necessidades das áreas internas.",
          "Com informações organizadas, torna-se possível identificar oportunidades de consolidação de demandas e melhorias nos processos."
        ]
      },
      {
        titulo: "Avaliação do mercado fornecedor",
        paragrafos: [
          "Conhecer o mercado permite identificar alternativas, avaliar a capacidade dos fornecedores e compreender os fatores que influenciam preços e disponibilidade.",
          "Essa análise contribui para decisões mais fundamentadas e reduz a dependência de critérios exclusivamente financeiros."
        ]
      },
      {
        titulo: "Negociação e acompanhamento de resultados",
        paragrafos: [
          "Após definir a estratégia de contratação, o comprador pode conduzir negociações com critérios claros e objetivos mensuráveis.",
          "O acompanhamento dos indicadores de desempenho e dos contratos permite avaliar os resultados e identificar oportunidades de melhoria contínua."
        ]
      }
    ]
  }
];

export function getPostBySlug(slug: string) {
  return posts.find((post) => post.slug === slug);
}

export function getRelatedPosts(slug: string) {
  const atual = getPostBySlug(slug);

  return posts
    .filter((post) => post.slug !== slug)
    .sort((a, b) =>
      Number(b.categoria === atual?.categoria) -
      Number(a.categoria === atual?.categoria)
    )
    .slice(0, 3);
}
